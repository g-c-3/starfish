package com.arkly.next.store

import java.text.Collator
import org.json.JSONObject

// "Count this toward" (src/js/moneyui.js askCount, Decision 895), pure JVM: which account an entry saved without one counts toward.
// Remembered choices keep the current app's shape: { method or @kind: { "a": account, "c": 1 when Cash in hand moves too } }.
object CountKit {
    const val NONE_KEY = "@none"

    /** The accounts that can be chosen: banks, cards and prepaid cards that are open, each sorted by name. */
    class Choices(val banks: List<String>, val cards: List<String>, val prepaid: List<String>)

    class Option(val value: String, val label: String)

    /** One step. [account] labels are account names, which the screen may add number digits to. */
    class Question(val prompt: Prompt, val options: List<Option>, val canRemember: Boolean)
    enum class Prompt { PART, WHICH_BANK, WHICH_CARD, WHICH_PREPAID, MOVE_CASH }

    /** [counter] is null when the question does not change the other side. [remember] is kept only once the entry is saved. */
    class Answer(val account: String, val counter: String?, val remember: Pair<String, JSONObject>?)

    class Step(val question: Question? = null, val answer: Answer? = null)

    fun choices(items: List<JSONObject>): Choices {
        val sort = Collator.getInstance()
        val open = BalanceKit.accountsOf(items).values.filter { it.closedAt == null && it.key != BalanceKit.key(BalanceKit.CASH) }
        fun of(type: String) = open.filter { it.type == type }.map { it.name }.sortedWith { a, b -> sort.compare(a, b) }
        return Choices(of("bank"), of("credit"), of("prepaid"))
    }

    fun keyOf(kind: String, method: String): String = if (MoneyKit.isBank(kind)) "@$kind" else method.trim().lowercase().ifEmpty { NONE_KEY }

    /** Asked only of an entry with no account; a move with both sides set already counts. */
    fun needed(account: String, splits: Boolean) = account.isBlank() && !splits

    /** A remembered account that no longer exists is asked again. */
    private fun live(rec: JSONObject?, choices: Choices): String? {
        if (rec == null || rec.isNull("a")) return null
        val a = rec.optString("a")
        val known = (listOf(BalanceKit.CASH) + choices.banks + choices.cards + choices.prepaid).map { BalanceKit.key(it) }
        return a.takeIf { it.isEmpty() || BalanceKit.key(it) in known }
    }

    /**
     * The questions for one entry. [counter] is the other side the form holds for a Deposit or Withdrawal:
     * Cash in hand or nothing is asked about; another account the person picked is kept.
     */
    class Flow(private val kind: String, private val method: String, private val choices: Choices, private val defaults: JSONObject, private val counter: String) {
        private var group = "" // the kind of account picked at the first step
        private var bank = ""
        private val key = keyOf(kind, method)
        private val asksCash = counter.isBlank() || BalanceKit.key(counter) == BalanceKit.key(BalanceKit.CASH)
        private val banks = choices.banks.filter { asksCash || BalanceKit.key(it) != BalanceKit.key(counter) }
        private var at: Question? = null

        fun start(): Step {
            val rec = defaults.optJSONObject(key)
            val known = live(rec, choices)
            if (MoneyKit.isBank(kind)) {
                if (!known.isNullOrEmpty() && (asksCash || BalanceKit.key(known) != BalanceKit.key(counter)))
                    return done(known, if (!asksCash) null else if (rec!!.optInt("c") != 0) BalanceKit.CASH else "", null)
                if (banks.isEmpty()) return done("", null, null)
                if (banks.size == 1) return bankPicked(banks[0])
                return ask(Question(Prompt.WHICH_BANK, banks.map { Option(it, it) }, false))
            }
            if (known != null) return done(known, null, null)
            val options = mutableListOf(Option("cash", "Cash in hand"))
            if (choices.banks.isNotEmpty()) options.add(Option("bank", "Bank account"))
            if (choices.cards.isNotEmpty()) options.add(Option("credit", "Credit card"))
            if (choices.prepaid.isNotEmpty()) options.add(Option("prepaid", "Prepaid card"))
            options.add(Option("none", "Don't count"))
            return ask(Question(Prompt.PART, options, true))
        }

        private var keep = false // the tick of the first step

        fun pick(index: Int, remember: Boolean): Step {
            val q = at ?: return start()
            val value = q.options[index].value
            return when (q.prompt) {
                Prompt.PART -> {
                    keep = remember
                    group = value
                    val list = when (value) { "bank" -> choices.banks; "credit" -> choices.cards; "prepaid" -> choices.prepaid; else -> emptyList() }
                    when {
                        value == "cash" -> counted(BalanceKit.CASH)
                        value == "none" -> counted("")
                        list.size == 1 -> counted(list[0])
                        else -> ask(Question(when (value) { "bank" -> Prompt.WHICH_BANK; "credit" -> Prompt.WHICH_CARD; else -> Prompt.WHICH_PREPAID }, list.map { Option(it, it) }, false))
                    }
                }
                Prompt.MOVE_CASH -> {
                    val cash = value == "yes"
                    done(bank, if (cash) BalanceKit.CASH else "", if (remember) key to JSONObject().put("a", bank).put("c", if (cash) 1 else 0) else null)
                }
                else -> if (MoneyKit.isBank(kind)) bankPicked(value) else counted(value)
            }
        }

        private fun bankPicked(name: String): Step {
            bank = name
            return if (asksCash) ask(Question(Prompt.MOVE_CASH, listOf(Option("yes", "Yes"), Option("no", "No")), true)) else done(name, null, null)
        }

        private fun counted(account: String) = done(account, null, if (keep) key to JSONObject().put("a", account) else null)
        private fun ask(q: Question): Step { at = q; return Step(question = q) }
        private fun done(account: String, counter: String?, remember: Pair<String, JSONObject>?) = Step(answer = Answer(account, counter, remember))
    }

    /** The name a remembered choice is listed under: the method as typed in an entry, else the key. */
    fun label(key: String, items: List<JSONObject>): String = when (key) {
        NONE_KEY -> "No payment method"
        "@deposit" -> "Deposit"
        "@withdrawal" -> "Withdrawal"
        else -> items.asReversed().map { if (it.isNull("method")) "" else it.optString("method").trim() }.firstOrNull { it.lowercase() == key } ?: key
    }
}
