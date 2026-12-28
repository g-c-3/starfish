package com.arkly.next

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import android.text.Editable
import android.text.InputType
import android.text.Spanned
import android.text.TextWatcher
import android.text.style.BackgroundColorSpan
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.text.style.UnderlineSpan
import android.util.TypedValue
import android.view.ActionMode
import android.view.Gravity
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.ScrollView
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.viewinterop.AndroidView
import com.arkly.next.store.NoteStyleKit
import kotlin.math.hypot
import kotlin.math.roundToInt

/** The note's colours, as the system's editor takes them. */
class NoteInk(val text: Int, val hint: Int, val accent: Int, val pens: List<Int>)

// The system's editor: it keeps the cursor in sight, scrolls under a dragged handle and owns the magnifier (Decision 951).
@SuppressLint("AppCompatCustomView")
private class NoteText(context: Context) : EditText(context) {
    var changed: ((String, TextRange) -> Unit)? = null
    var moved: ((TextRange) -> Unit)? = null
    var writing = false // the page is writing, not the person
    private val mine = mutableListOf<Any>()
    private var drawn: List<Any?> = emptyList()

    override fun onSelectionChanged(start: Int, end: Int) {
        super.onSelectionChanged(start, end)
        if (!writing) moved?.invoke(TextRange(start.coerceAtLeast(0), end.coerceAtLeast(0)))
    }

    // Pasted words come without the styles of where they were copied from, which would not be stored.
    override fun onTextContextMenuItem(id: Int) = super.onTextContextMenuItem(if (id == android.R.id.paste) android.R.id.pasteAsPlainText else id)

    // The selection menu is placed by what can be seen of the selection, so it goes above the note, not over the tools under it.
    override fun startActionMode(callback: ActionMode.Callback, type: Int): ActionMode? {
        if (callback !is ActionMode.Callback2) return super.startActionMode(callback, type)
        return super.startActionMode(object : ActionMode.Callback2() {
            override fun onCreateActionMode(mode: ActionMode, menu: Menu) = callback.onCreateActionMode(mode, menu)
            override fun onPrepareActionMode(mode: ActionMode, menu: Menu) = callback.onPrepareActionMode(mode, menu)
            override fun onActionItemClicked(mode: ActionMode, item: MenuItem) = callback.onActionItemClicked(mode, item)
            override fun onDestroyActionMode(mode: ActionMode) = callback.onDestroyActionMode(mode)
            override fun onGetContentRect(mode: ActionMode, view: View, outRect: Rect) {
                callback.onGetContentRect(mode, view, outRect)
                val seen = Rect()
                if (!view.getLocalVisibleRect(seen)) return
                outRect.top = outRect.top.coerceIn(seen.top, seen.bottom)
                outRect.bottom = outRect.bottom.coerceIn(outRect.top, seen.bottom)
            }
        }, type)
    }

    private var fresh = false // this touch is the one that brings the focus here

    // Coming from the Title, Compose puts the keyboard away as its field is left, after this one asked for it: it is asked for again.
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) fresh = !isFocused
        val taken = super.onTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_UP && fresh) postDelayed({
            if (isFocused) context.getSystemService(InputMethodManager::class.java)?.showSoftInput(this, 0)
        }, 120)
        return taken
    }

    /** Keeps a place in sight, with a line to spare on both sides. */
    fun show(at: Int) {
        val l = layout ?: return
        val line = l.getLineForOffset(at.coerceIn(0, length()))
        val spare = lineHeight
        requestRectangleOnScreen(Rect(0, totalPaddingTop + l.getLineTop(line) - spare, width, totalPaddingTop + l.getLineBottom(line) + spare * 2))
    }

    fun style(marks: IntArray, found: List<Int>, current: Int, length: Int, pens: List<Int>) {
        val now = listOf(text.toString(), marks.toList(), found, current, length, pens)
        if (now == drawn) return
        drawn = now
        val words = text
        mine.forEach(words::removeSpan)
        mine.clear()
        fun put(span: Any, from: Int, to: Int) { words.setSpan(span, from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE); mine.add(span) }
        val n = minOf(words.length, marks.size)
        var from = 0
        for (i in 1..n) if (i == n || marks[i] != marks[from]) {
            val m = marks[from]
            val bold = m and NoteStyleKit.BOLD != 0
            val italic = m and NoteStyleKit.ITALIC != 0
            if (bold || italic) put(StyleSpan(if (bold && italic) Typeface.BOLD_ITALIC else if (bold) Typeface.BOLD else Typeface.ITALIC), from, i)
            if (m and NoteStyleKit.UNDERLINE != 0) put(UnderlineSpan(), from, i)
            if (NoteStyleKit.colour(m) > 0) put(ForegroundColorSpan(pens[NoteStyleKit.colour(m) - 1]), from, i)
            from = i
        }
        found.forEachIndexed { k, at ->
            if (at + length <= words.length) put(BackgroundColorSpan(if (k == current) 0x99D7B56D.toInt() else 0x4DD7B56D), at, at + length)
        }
    }
}

// Scrolls the note, keeps the cursor in sight when the keyboard takes room, and reads two fingers as the text's size.
private class NoteScroll(context: Context) : ScrollView(context) {
    val edit = NoteText(context)
    var place = IntArray(2) // the first letter of the top line, and how far past its top; held by the page
    var gone = 0 // the last Find step shown
    var filled = false
    var size = 16f
    var sized: ((Float, Boolean) -> Unit)? = null
    var back = false // the old place waits for the text to be laid out
    private var pinching = false
    private var apart = 0f
    private var was = 16f

    init { isFillViewport = true; addView(edit, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)) }

    // Compose does not clip a view to its place, so the scrolled text would be drawn over the whole screen.
    override fun draw(canvas: Canvas) {
        canvas.clipRect(scrollX, scrollY, scrollX + width, scrollY + height)
        super.draw(canvas)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (h < oldh && edit.isFocused) post { edit.show(edit.selectionStart) }
    }

    override fun onScrollChanged(l: Int, t: Int, oldl: Int, oldt: Int) {
        super.onScrollChanged(l, t, oldl, oldt)
        val shown = edit.layout ?: return
        if (back) return // not before the old place is back
        // Kept by the text, not by the pixel, so it holds when the text size changes.
        val line = shown.getLineForVertical((t - edit.totalPaddingTop).coerceAtLeast(0))
        place[0] = shown.getLineStart(line)
        place[1] = t - edit.totalPaddingTop - shown.getLineTop(line)
    }

    // The old place is put back after a layout: before one, a scroll has nowhere to go and stays at the top.
    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        val shown = edit.layout ?: return
        if (!back || !filled || edit.height == 0) return
        back = false
        val line = shown.getLineForOffset(place[0].coerceIn(0, edit.length()))
        scrollTo(0, (edit.totalPaddingTop + shown.getLineTop(line) + place[1]).coerceAtLeast(0))
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        val over = event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL
        if (event.pointerCount >= 2 && !pinching) {
            pinching = true; apart = 0f
            parent?.requestDisallowInterceptTouchEvent(true) // two fingers are never a swipe to another note
            val stop = MotionEvent.obtain(event)
            stop.action = MotionEvent.ACTION_CANCEL
            super.dispatchTouchEvent(stop)
            stop.recycle()
        }
        if (!pinching) return super.dispatchTouchEvent(event)
        if (event.pointerCount >= 2) {
            val now = hypot(event.getX(0) - event.getX(1), event.getY(0) - event.getY(1))
            if (apart == 0f) { if (now > 10f) { apart = now; was = size } }
            else sized?.invoke((was * now / apart).roundToInt().coerceIn(10, 42).toFloat(), false)
        }
        if (over) { pinching = false; sized?.invoke(size, true) }
        return true
    }
}

private fun Context.hideKeys(token: android.os.IBinder?) { getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(token, 0) }

/** The note's text. [goTo] counts the Find steps: each brings the selection into sight and puts the keyboard away. */
@Composable
fun NoteEdit(
    value: TextFieldValue, marks: IntArray, found: List<Int>, current: Int, length: Int, size: Float, goTo: Int, place: IntArray, ink: NoteInk,
    modifier: Modifier, changed: (String, TextRange) -> Unit, moved: (TextRange) -> Unit, sized: (Float, Boolean) -> Unit, focused: (Boolean) -> Unit,
) {
    AndroidView(
        factory = { context ->
            val box = NoteScroll(context)
            val edit = box.edit
            val pad = (14 * context.resources.displayMetrics.density).roundToInt()
            box.gone = goTo
            box.place = place
            box.back = true
            edit.background = null
            edit.gravity = Gravity.TOP or Gravity.START
            edit.setPadding(pad, pad, pad, pad)
            edit.hint = "Note"
            edit.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            edit.isSaveEnabled = false
            edit.setLineSpacing(0f, 1.2f)
            edit.addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: Editable) {
                    if (!edit.writing) edit.changed?.invoke(s.toString(), TextRange(edit.selectionStart.coerceAtLeast(0), edit.selectionEnd.coerceAtLeast(0)))
                }
            })
            box
        },
        modifier = modifier.clipToBounds(),
        onRelease = { it.context.hideKeys(it.windowToken) },
        update = { box ->
            val edit = box.edit
            edit.changed = changed
            edit.moved = moved
            edit.setOnFocusChangeListener { _, has -> focused(has) }
            box.sized = sized
            if (box.size != size || !box.filled) edit.setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            box.size = size
            edit.setTextColor(ink.text)
            edit.setHintTextColor(ink.hint)
            edit.highlightColor = (ink.accent and 0xFFFFFF) or 0x55000000
            if (Build.VERSION.SDK_INT >= 29) {
                listOf(edit.textCursorDrawable, edit.textSelectHandle, edit.textSelectHandleLeft, edit.textSelectHandleRight).forEach { it?.mutate()?.setTint(ink.accent) }
            }
            // Only the stretch that differs is written, so the rest of the note stays where it is.
            edit.writing = true
            val old = edit.text.toString()
            var differs = false
            if (old != value.text) {
                val new = value.text
                var head = 0
                while (head < old.length && head < new.length && old[head] == new[head]) head++
                var tail = 0
                while (tail < old.length - head && tail < new.length - head && old[old.length - 1 - tail] == new[new.length - 1 - tail]) tail++
                edit.text.replace(head, old.length - tail, new, head, new.length - tail)
                differs = true
            }
            val from = value.selection.start.coerceIn(0, edit.length())
            val to = value.selection.end.coerceIn(0, edit.length())
            if (edit.selectionStart != from || edit.selectionEnd != to) { edit.setSelection(from, to); differs = true }
            edit.style(marks, found, current, length, ink.pens)
            edit.writing = false
            if (!box.filled) {
                box.filled = true
                box.requestLayout()
            } else if (box.gone != goTo) {
                box.gone = goTo
                edit.requestFocus()
                edit.context.hideKeys(edit.windowToken)
                edit.post { edit.show(from) }
            } else if (differs) edit.post { edit.show(to) }
        },
    )
}
