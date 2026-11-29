// help-content.js — the text of Settings > Help. Plain data: a section has topics; a topic has a title, search keywords and any of
// p (paragraphs), steps (numbered), good (things worth knowing) and limit (honest limits). Written in the app's own words.
export const HELP = [
  {
    id: "start", icon: "i-info", title: "Start here", short: "Start",
    blurb: "What Arkly is, and your first minute with it.",
    topics: [
      {
        t: "What Arkly is", k: "about offline private account server ads",
        p: ["Arkly captures notes, voice recordings, pictures, PDFs, files, reminders, locations and money in one place, and keeps all of it on this phone.",
            "There is no account to make, no server behind it and no ads. Nothing leaves the phone unless you share it, export it, or turn on the optional Google Drive backup."]
      },
      {
        t: "Your first minute", k: "begin first capture label tag search tutorial",
        steps: ["On Home, choose what to capture: a note, a voice recording, a picture, a PDF, a file, a reminder, a location or a money entry.",
                "Give it a name. Every item needs one before it saves; the name is how voice, picture, PDF and file items are found later.",
                "Add up to three tags if you want another way to find it.",
                "Find it again with search, or open its folder."]
      },
      {
        t: "What makes Arkly different", k: "special features privacy offline vault rules unique",
        good: ["Fully offline by default: capture, search, reminders, money and local backup need no connection.",
               "No automated guessing: reminders and tags come from what you type or choose, and money amounts are never read out of your notes.",
               "A Private Vault: any kind of item can be made private and is encrypted on the phone under its own PIN.",
               "Three separate locks (app password, Vault PIN, backup passkey) that never open each other.",
               "Optional backups you control: a file you keep, or Google Drive, with a hidden continuous copy if you want one.",
               "Everything is built in: Word, Excel, PowerPoint, PDF, EPUB, archive and text viewers need no other app."]
      },
      {
        t: "Home-screen widget", k: "widget quick capture shortcut home screen",
        p: ["The quick-capture widget on your home screen captures straight into Arkly. What it captures waits safely and turns into ordinary Home items the next time the app opens."]
      }
    ]
  },
  {
    id: "organise", icon: "i-folder-plus", title: "Capture & organise", short: "Organise",
    blurb: "Names, tags, search, selecting, Trash and the Vault.",
    topics: [
      {
        t: "Names (labels)", k: "label name title required rename",
        p: ["Every item has a name, and saving waits until you give one. Names are what make voice recordings, pictures, PDFs and files searchable, because Arkly does not listen to audio or read pictures."],
        good: ["Rename later from the item's own screen, or rename many at once (see Select and act)."]
      },
      {
        t: "Tags", k: "tag tags chip suggestion saved label organise three",
        steps: ["In the Name and tags sheet, type a tag and tap +. The counter shows how many of the three you have used.",
                "Tap the arrow button beside + to open the saved tags, search them, and tap one to add it.",
                "While you type, matching saved tags appear in a card; tap one to use it."],
        good: ["Up to three tags per item. Money entries have tags too.",
               "Settings > Personalise > Tags Management lists every tag: add, rename or delete one, and switch the suggestions on or off."]
      },
      {
        t: "Search", k: "search find full text fts folder trash",
        p: ["Notes are searched by name and by everything written in them. Voice, pictures, PDFs and files are searched by name and tags.",
           "Each folder has its own search field that folds away when you are not using it, and the Trash has one too."],
        limit: ["No text is read out of pictures or PDFs, and voice is not turned into text, so those are found only by their name and tags."]
      },
      {
        t: "Select and act", k: "select drag share download make pdf move delete rename numbering batch bulk",
        steps: ["Enter selection mode with Select, then drag across items to select many, as in Google Photos.",
                "Use the bar: Share, Download, Make a PDF, Move or Delete.",
                "To rename several at once, choose Rename and set a numbering pattern."],
        good: ["Back leaves selection mode first."]
      },
      {
        t: "Trash", k: "trash delete restore recover bin preview",
        p: ["Deleted items go to the Trash first. Open it to search, preview, restore or delete for good."]
      },
      {
        t: "Move between Home and Vault", k: "move vault home private transfer",
        p: ["An item can move from Home into the Private Vault and back. Moving into the Vault encrypts it; moving out makes it an ordinary Home item."]
      }
    ]
  },
  {
    id: "notes", icon: "i-note", title: "Notes & dictation", short: "Notes",
    blurb: "Writing, the Notes list and grid, the Mic, and what happens to unsaved text.",
    topics: [
      {
        t: "Writing a note", k: "note editor title save undo redo find list indent colour bold size lines wrap ruled tab goto",
        p: ["Every change is saved at once, in place. The first line is the title.",
           "The tool row has Lines (Text Wrap and Ruled Lines), Tab, Go to line, Undo, Redo, Find, List, colours, and B, I and U."],
        good: ["Pinch the text with two fingers to change its size, from 10 to 42.",
               "List has an indentation choice (Origin, Full or None).",
               "Swipe sideways to move to the next or previous note."]
      },
      {
        t: "List and Grid", k: "grid list notes cards columns pinch split view wide tablet",
        p: ["The Notes folder has a List or Grid button beside its search. The grid shows a card per note with its name and a preview; pinch to show 1 to 5 cards per row.",
           "On a wide window, Notes shows the list on the left and the open note beside it."]
      },
      {
        t: "Dictation with the Mic", k: "mic dictation speech voice typing language auto-detect online internet",
        steps: ["In the note editor, tap Mic.",
                "Choose a language from the menu (Recent lists the ones you used), or Auto-detect.",
                "Tap Start, speak, tap Stop."],
        limit: ["Dictation needs an internet connection: while the Mic is on, the phone's own speech recognizer sends your voice to Google's speech service. Arkly makes no request itself and keeps no audio."]
      },
      {
        t: "Unsaved work is kept", k: "autosave draft lock background recover lost",
        p: ["If the app locks or closes with text you had not saved, Arkly keeps it. At the next unlock it is written back to the note you were editing, or saved as a new note named Autosave with the date and time.",
           "A voice take lost to a lock or to the app leaving the screen is saved as an Autosave entry, and open forms (reminder, location, money) are kept the same way."]
      }
    ]
  },
  {
    id: "reminders", icon: "i-reminder", title: "Reminders", short: "Reminders",
    blurb: "Creating, ringing, snoozing and tuning reminders.",
    topics: [
      {
        t: "Make a reminder", k: "reminder create date time repeat alarm notification",
        steps: ["Choose Reminder on Home.", "Name it and set the date, the time and, if you want, a repeat.", "Add a note and choose its sound and vibration, or use the same as all reminders."]
      },
      {
        t: "Tabs", k: "tabs all upcoming completed log swipe",
        p: ["Reminders has three tabs: All, Upcoming (the one that opens first, grouped by period) and Completed, with a log of when each was done. Swipe sideways to move between tabs."]
      },
      {
        t: "When one rings", k: "ring snooze done stop lock screen card notification vibration bell volume power",
        p: ["The notification has Snooze and Done, so you can deal with it without opening the app. Over the lock screen, a reminder card appears with swipe-to-Snooze and swipe-to-Stop.",
           "Vibration lasts about a minute and stops with Done or Snooze. Pressing a volume or the power key silences a ring."],
        good: ["Android 14 and later ask you to allow the lock-screen card; Arkly asks once."]
      },
      {
        t: "Sound settings", k: "sound alarm notification tone volume rising speaker vibration test custom audio",
        p: ["Reminder settings choose the phone's notification sound or alarm sound, or your own audio file, with an option for rising volume and a Test button."]
      },
      {
        t: "Vault reminders", k: "vault private reminder notification text",
        p: ["A reminder can be private. Its notification reads only Vault Reminder, and its name stays encrypted."]
      },
      {
        t: "Good to know about timing", k: "battery optimisation do not disturb delay late silent limit",
        limit: ["Reminders are notifications with a tone, not system alarms. Android battery saving or Do Not Disturb can delay or mute them, so allow Arkly's notifications and keep battery saving off for it."]
      }
    ]
  },
  {
    id: "money", icon: "i-money", title: "Money", short: "Money",
    blurb: "Tracking what you spent, lent, received and borrowed.",
    topics: [
      {
        t: "Four kinds", k: "money spent lent received borrowed repayment expense amount currency",
        p: ["A money entry is Spent, Lent, Received or Borrowed. Lent and borrowed entries take repayments, so you can see what is still owed.",
           "Choose your currency symbol in Settings > Personalise > Currency."]
      },
      {
        t: "Entered by you only", k: "detect automatic scan notes amount",
        p: ["Arkly never reads your notes to find amounts. Every money entry is one you made on purpose, and it can have a note and tags."]
      },
      {
        t: "Money in the Vault", k: "vault private money encrypted",
        p: ["A money entry can be private. Its details are encrypted under the Vault key and shown only while the Vault is open."]
      }
    ]
  },
  {
    id: "media", icon: "i-image", title: "Pictures, video, PDFs & files", short: "Files",
    blurb: "The Gallery, the viewers and editors, and the file explorer.",
    topics: [
      {
        t: "Gallery", k: "gallery photo picture video camera capture phone grid list pinch drag select swipe",
        steps: ["Add a picture or video from the file chooser, capture one with the camera app, or open Phone to browse your phone's photos and videos.",
                "Switch between Grid and List. Pinch to show 3 to 9 per row. Drag across tiles to select several.",
                "Open one and swipe sideways to move through the others; tap to hide the title bar."]
      },
      {
        t: "Video", k: "video player fullscreen controls",
        p: ["Videos play in Arkly's own player, with its own controls and a full-screen mode."]
      },
      {
        t: "PDF", k: "pdf viewer mark highlight draw edit merge make pdf combine",
        p: ["The PDF viewer has reading tools and an edit mode where you place marks that stay selectable until you save. Once saved, marks are fixed in the file.",
           "Make a PDF builds a PDF from the items you select, and Merge joins PDFs."],
        good: ["Tap the page to fold the title bars away."]
      },
      {
        t: "Word, Excel, PowerPoint and more", k: "word excel powerpoint docx xlsx pptx odt ods odp doc xls ppt epub rtf markdown html archive zip hex office edit convert",
        p: ["Arkly reads Word, Excel and PowerPoint files (and their OpenDocument forms), EPUB, RTF, Markdown, HTML, archives and plain text by itself, and shows unknown files as a hex and details view.",
           "You can edit docx and odt, xlsx, xls and ods, and pptx and odp files. An old doc, xls or ppt can be saved as docx, xlsx or pptx to continue editing, and a PowerPoint can be saved as a PDF copy."],
        limit: ["Arkly draws these files itself, so a rare layout can differ from how Word, Excel or PowerPoint would show it."]
      },
      {
        t: "File explorer", k: "explorer files browse zip 7z extract compress archive storage open with",
        steps: ["Open the File explorer to browse the phone's storage.", "Select items, then choose Compress to make a ZIP or 7z (with levels, and a password for ZIP), or Extract to unpack.", "Archives inside archives open too. Pull down to refresh."],
        good: ["Large files open from the Files folder, and Open with offers other apps."]
      }
    ]
  },
  {
    id: "location", icon: "i-location", title: "Location & maps", short: "Location",
    blurb: "Saving where you are, and viewing it on a map.",
    topics: [
      {
        t: "Save a location", k: "location gps compass fix live share label coordinates",
        steps: ["Choose Location on Home.", "If the phone's location switch is off, Arkly asks Android's own dialog to turn it on; if you decline, nothing is saved.", "Name it and save. The compass turns with the phone and holds north in any pose."],
        good: ["Share sends the name and a map link."]
      },
      {
        t: "Maps are optional", k: "map provider show map verify link online",
        p: ["Maps are off until you set up up to two map providers. Show map and Verify link run only when you tap them, and they are the only parts of location that go online."]
      }
    ]
  },
  {
    id: "privacy", icon: "i-shield", title: "Privacy & security", short: "Security",
    blurb: "The three locks, the Vault, and what is hidden or encrypted.",
    topics: [
      {
        t: "Three separate locks", k: "password pin passkey credentials lock recover forgot reset independent",
        p: ["The app-open password (optional), the Vault PIN and the backup passkey are separate. None of them opens another.",
           "Forgot the app password? Prove you hold the backup passkey to reset it. Forgot the Vault PIN? It cannot be recovered; the only option is to reset and wipe the Vault.",
           "To change the Vault PIN, use Settings > Security & privacy > Vault PIN, or Vault Settings: both do the same thing and ask for the current PIN (or your fingerprint)."],
        limit: ["The backup passkey is never stored. Without it a backup cannot be opened, so keep it somewhere safe."]
      },
      {
        t: "The Private Vault", k: "vault private encrypted pin hidden search lock",
        p: ["Any kind of item can be private. Vault items are encrypted on the phone under a key made from your Vault PIN, are left out of normal search, and appear only inside the Vault once it is unlocked.",
           "The Vault has its own idle timer and locks as soon as the app leaves the screen."]
      },
      {
        t: "App lock and fingerprint", k: "app lock auto lock biometric fingerprint password quick access idle",
        p: ["An app-open password is optional; without one the app opens straight to Home. With one, the app locks when it goes to the background and after the idle time you choose.",
           "A fingerprint can stand in for typing the password or the Vault PIN. It is off by default and set separately for each lock."]
      },
      {
        t: "Database encryption", k: "database encryption encrypted at rest sqlite",
        p: ["The whole database is encrypted on the phone, and search keeps working. Settings > Security & privacy > Database encryption shows its state and lets you turn it on."]
      },
      {
        t: "Privacy Screen", k: "privacy screen screenshot recent apps blank task switcher",
        p: ["Privacy Screen (off by default) shows a blank preview in the recent-apps view and blocks screenshots and screen recording of Arkly. Both come from one Android setting, so they switch on and off together."]
      },
      {
        t: "Storage & data", k: "your data storage breakdown size database count transparency space clear old bar",
        p: ["Settings > Storage & data shows how many items are on the device and the space they take, with a coloured bar and a row for each kind of item.",
            "Clear old moves the items of that kind that are older than 30 days to the Trash. You are asked first, and you can still restore them from the Trash."]
      },
      {
        t: "What goes online", k: "network online internet request update drive mic map",
        good: ["Google Drive backup, only if you turn it on.",
               "Check for updates, one request each time you tap it.",
               "Show map and Verify link, only when you tap them.",
               "The Mic, through the phone's own speech recognizer.",
               "Nothing else. There are no ads and no tracking."]
      }
    ]
  },
  {
    id: "backup", icon: "i-cloud", title: "Backup & restore", short: "Backup",
    blurb: "Backup files, Google Drive, continuous backup and restoring.",
    topics: [
      {
        t: "Local backup file", k: "backup export restore import file passkey append overwrite safety",
        steps: ["Open Settings > Backup & sync > Backup & Restore (local).", "Export Now makes one encrypted file under a backup passkey you choose.", "To restore, pick the file and enter the passkey."],
        good: ["Append is the default: it adds what is missing and skips exact duplicates.",
               "Overwrite replaces what is on the phone. Arkly says plainly what it will replace and makes a safety backup first."],
        limit: ["Keep the passkey. Arkly does not store it and cannot open the file without it."]
      },
      {
        t: "Google Drive backup", k: "google drive backup connect account sign in browser automatic folder",
        steps: ["Open Settings > Backup & sync > Google Drive Backup.",
                "Tap Connect Google Drive to use an account already on the phone, or Sign in with browser to sign in without adding the account to the phone.",
                "Choose Back up now, or switch on automatic backup."],
        good: ["Backups appear in a folder called Arkly Backups in your Drive. Arkly can see only files it made itself."]
      },
      {
        t: "Continuous backup", k: "continuous backup perpetual hidden app data library follow change automatic drive",
        steps: ["Connect Google Drive, then switch on Continuous backup.", "Confirm it is you, then enter a backup passkey. It is asked once and never stored."],
        good: ["Each change is encrypted on the phone and kept in Drive's hidden app data, which does not show among your Drive files.",
               "On a new phone, connect Drive and use Restore from Drive library with the same passkey. It adds to the phone and never replaces."],
        limit: ["It uploads only while the app is open; the status line says when it last checked.",
                "One phone writes a library. Files over 150 MB are not included. The hidden space counts toward your Drive storage."]
      },
      {
        t: "Disconnecting", k: "disconnect sign out drive remove",
        p: ["Disconnect first shows what will stop, then asks for your app password, Vault PIN or fingerprint. Backups already on Drive stay there."]
      }
    ]
  },
  {
    id: "settings", icon: "i-gear", title: "Settings map", short: "Settings",
    blurb: "What each Settings card does.",
    topics: [
      {
        t: "The overview at the top", k: "overview dashboard tiles status security storage backup version summary",
        p: ["The top of Settings is a live overview. Each tile opens the section it describes."],
        good: ["Security: how many of the four protections are on (app lock, Vault PIN, database encryption, Privacy Screen).",
               "Storage: the space Arkly uses and how many entries there are.",
               "Backup: how long ago the last backup was, and whether Google Drive and Continuous backup are on.",
               "Arkly: the version you have. Tap it to check for updates.",
               "Vault Settings has its own overview: how many private items, whether a PIN and fingerprint unlock are set, and the auto-lock time."]
      },
      {
        t: "Settings at a glance", k: "settings sections where find appearance dark mode icon currency updates hub",
        good: ["Security & privacy: App lock, Vault PIN, Privacy Screen and Database encryption.",
               "Storage & data: space used by each kind of item, Clear old, and Export Now.",
               "Backup & sync: Backup & Restore (local) and Google Drive Backup, with continuous backup.",
               "Personalise: dark mode and the app icon, Tags Management, and Currency.",
               "Help & about: this guide, and Updates.",
               "Vault Settings (inside the Vault): PIN, fingerprint unlock and auto-lock."]
      }
    ]
  },
  {
    id: "limits", icon: "i-lock", title: "Limits & honest notes", short: "Limits",
    blurb: "What Arkly does not do, so nothing surprises you.",
    topics: [
      {
        t: "What Arkly does not do", k: "limit limitation cannot no cloud sync ios ocr transcription account",
        limit: ["Android only. It is installed from an APK, not from an app store.",
                "No cloud sync and no account. To move to a new phone, use a backup file or Drive.",
                "No text recognition in pictures or PDFs, and no transcription of voice.",
                "A forgotten Vault PIN cannot be recovered.",
                "Dictation needs a connection.",
                "Reminders are notifications with a tone, not system alarms: battery saving and Do Not Disturb can delay or mute them."]
      },
      {
        t: "Updating the app", k: "update version apk install check",
        steps: ["Open Settings > Help & about > Updates and tap Check for updates, or tap the Arkly tile at the top of Settings.", "If a newer version exists, download it and install it over the current one; your data stays."],
        good: ["The check is one request, made only when you tap it."]
      }
    ]
  },
  {
    id: "tips", icon: "i-search", title: "Gestures & shortcuts", short: "Tips",
    blurb: "Small moves that save time.",
    topics: [
      {
        t: "Going back", k: "back gesture exit swipe press again edge dialog outside",
        good: ["The system Back button and gesture close the top-most thing first.",
               "On Home or the Vault, the first Back says Press again to exit (or Swipe again to exit); a second within three seconds leaves the app.",
               "With button navigation, swipe from the left edge to close an open page.",
               "A tap outside a dialog or sheet acts as Back."]
      },
      {
        t: "Touch gestures", k: "gesture pinch swipe pull refresh drag tap hide",
        good: ["Pinch: note text size, Notes grid columns, Gallery columns.",
               "Swipe sideways: next or previous note, between Voice, Reminder and Location pages, between reminder tabs, between pictures.",
               "Drag across tiles to select many.",
               "Pull down in the file explorer to refresh.",
               "Tap a picture or PDF to fold the title bar."]
      },
      {
        t: "Using this Help", k: "help search guide find",
        p: ["Tap the magnifier at the top to search. The search box fades away when you touch anywhere else, and the results stay; tap the magnifier again to bring it back, or Clear to see everything."]
      }
    ]
  }
];
