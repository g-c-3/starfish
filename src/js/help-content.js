// help-content.js — the text of Settings > Help, read from the string table in the language in force (Decisions 703, 704). A section has topics; a topic has a title (t), search keywords (k) and any of
// p (paragraphs), steps (numbered), good (things worth knowing) and limit (honest limits). Written in the app's own words. The structure and the icons are code; every word is a key, js.helpcontent.<section>.<topic>.<field>.
import { t as hc } from './i18n.js';

export function helpData() {
  return [
  {
    id: "start", icon: "i-info", title: hc('js.helpcontent.start.title'), short: hc('js.helpcontent.start.short'),
    blurb: hc('js.helpcontent.start.blurb'),
    topics: [
      { t: hc('js.helpcontent.start.what_arkly_is.t'), k: hc('js.helpcontent.start.what_arkly_is.k'), p: [hc('js.helpcontent.start.what_arkly_is.p1'), hc('js.helpcontent.start.what_arkly_is.p2')] },
      { t: hc('js.helpcontent.start.your_first_minute.t'), k: hc('js.helpcontent.start.your_first_minute.k'), steps: [hc('js.helpcontent.start.your_first_minute.steps1'), hc('js.helpcontent.start.your_first_minute.steps2'), hc('js.helpcontent.start.your_first_minute.steps3'), hc('js.helpcontent.start.your_first_minute.steps4')] },
      { t: hc('js.helpcontent.start.what_makes_arkly_different.t'), k: hc('js.helpcontent.start.what_makes_arkly_different.k'), good: [hc('js.helpcontent.start.what_makes_arkly_different.good1'), hc('js.helpcontent.start.what_makes_arkly_different.good2'), hc('js.helpcontent.start.what_makes_arkly_different.good3'), hc('js.helpcontent.start.what_makes_arkly_different.good4'), hc('js.helpcontent.start.what_makes_arkly_different.good5'), hc('js.helpcontent.start.what_makes_arkly_different.good6')] },
      { t: hc('js.helpcontent.start.home_screen_widget.t'), k: hc('js.helpcontent.start.home_screen_widget.k'), p: [hc('js.helpcontent.start.home_screen_widget.p1')] },
    ]
  },
  {
    id: "organise", icon: "i-folder-plus", title: hc('js.helpcontent.organise.title'), short: hc('js.helpcontent.organise.short'),
    blurb: hc('js.helpcontent.organise.blurb'),
    topics: [
      { t: hc('js.helpcontent.organise.names_labels.t'), k: hc('js.helpcontent.organise.names_labels.k'), p: [hc('js.helpcontent.organise.names_labels.p1')], good: [hc('js.helpcontent.organise.names_labels.good1')] },
      { t: hc('js.helpcontent.organise.tags.t'), k: hc('js.helpcontent.organise.tags.k'), steps: [hc('js.helpcontent.organise.tags.steps1'), hc('js.helpcontent.organise.tags.steps2'), hc('js.helpcontent.organise.tags.steps3')], good: [hc('js.helpcontent.organise.tags.good1'), hc('js.helpcontent.organise.tags.good2')] },
      { t: hc('js.helpcontent.organise.search.t'), k: hc('js.helpcontent.organise.search.k'), p: [hc('js.helpcontent.organise.search.p1'), hc('js.helpcontent.organise.search.p2')], limit: [hc('js.helpcontent.organise.search.limit1')] },
      { t: hc('js.helpcontent.organise.select_and_act.t'), k: hc('js.helpcontent.organise.select_and_act.k'), steps: [hc('js.helpcontent.organise.select_and_act.steps1'), hc('js.helpcontent.organise.select_and_act.steps2'), hc('js.helpcontent.organise.select_and_act.steps3')], good: [hc('js.helpcontent.organise.select_and_act.good1')] },
      { t: hc('js.helpcontent.organise.trash.t'), k: hc('js.helpcontent.organise.trash.k'), p: [hc('js.helpcontent.organise.trash.p1')] },
      { t: hc('js.helpcontent.organise.move_between_home_and_vault.t'), k: hc('js.helpcontent.organise.move_between_home_and_vault.k'), p: [hc('js.helpcontent.organise.move_between_home_and_vault.p1')] },
    ]
  },
  {
    id: "notes", icon: "i-note", title: hc('js.helpcontent.notes.title'), short: hc('js.helpcontent.notes.short'),
    blurb: hc('js.helpcontent.notes.blurb'),
    topics: [
      { t: hc('js.helpcontent.notes.writing_a_note.t'), k: hc('js.helpcontent.notes.writing_a_note.k'), p: [hc('js.helpcontent.notes.writing_a_note.p1'), hc('js.helpcontent.notes.writing_a_note.p2')], good: [hc('js.helpcontent.notes.writing_a_note.good1'), hc('js.helpcontent.notes.writing_a_note.good2'), hc('js.helpcontent.notes.writing_a_note.good3')] },
      { t: hc('js.helpcontent.notes.list_and_grid.t'), k: hc('js.helpcontent.notes.list_and_grid.k'), p: [hc('js.helpcontent.notes.list_and_grid.p1'), hc('js.helpcontent.notes.list_and_grid.p2')] },
      { t: hc('js.helpcontent.notes.dictation_with_the_mic.t'), k: hc('js.helpcontent.notes.dictation_with_the_mic.k'), steps: [hc('js.helpcontent.notes.dictation_with_the_mic.steps1'), hc('js.helpcontent.notes.dictation_with_the_mic.steps2'), hc('js.helpcontent.notes.dictation_with_the_mic.steps3')], limit: [hc('js.helpcontent.notes.dictation_with_the_mic.limit1')] },
      { t: hc('js.helpcontent.notes.unsaved_work_is_kept.t'), k: hc('js.helpcontent.notes.unsaved_work_is_kept.k'), p: [hc('js.helpcontent.notes.unsaved_work_is_kept.p1'), hc('js.helpcontent.notes.unsaved_work_is_kept.p2')] },
    ]
  },
  {
    id: "reminders", icon: "i-reminder", title: hc('js.helpcontent.reminders.title'), short: hc('js.helpcontent.reminders.short'),
    blurb: hc('js.helpcontent.reminders.blurb'),
    topics: [
      { t: hc('js.helpcontent.reminders.make_a_reminder.t'), k: hc('js.helpcontent.reminders.make_a_reminder.k'), steps: [hc('js.helpcontent.reminders.make_a_reminder.steps1'), hc('js.helpcontent.reminders.make_a_reminder.steps2'), hc('js.helpcontent.reminders.make_a_reminder.steps3')] },
      { t: hc('js.helpcontent.reminders.tabs.t'), k: hc('js.helpcontent.reminders.tabs.k'), p: [hc('js.helpcontent.reminders.tabs.p1')] },
      { t: hc('js.helpcontent.reminders.when_one_rings.t'), k: hc('js.helpcontent.reminders.when_one_rings.k'), p: [hc('js.helpcontent.reminders.when_one_rings.p1'), hc('js.helpcontent.reminders.when_one_rings.p2')], good: [hc('js.helpcontent.reminders.when_one_rings.good1')] },
      { t: hc('js.helpcontent.reminders.sound_settings.t'), k: hc('js.helpcontent.reminders.sound_settings.k'), p: [hc('js.helpcontent.reminders.sound_settings.p1')] },
      { t: hc('js.helpcontent.reminders.vault_reminders.t'), k: hc('js.helpcontent.reminders.vault_reminders.k'), p: [hc('js.helpcontent.reminders.vault_reminders.p1')] },
      { t: hc('js.helpcontent.reminders.good_to_know_about_timing.t'), k: hc('js.helpcontent.reminders.good_to_know_about_timing.k'), limit: [hc('js.helpcontent.reminders.good_to_know_about_timing.limit1')] },
    ]
  },
  {
    id: "money", icon: "i-money", title: hc('js.helpcontent.money.title'), short: hc('js.helpcontent.money.short'),
    blurb: hc('js.helpcontent.money.blurb'),
    topics: [
      { t: hc('js.helpcontent.money.four_kinds.t'), k: hc('js.helpcontent.money.four_kinds.k'), p: [hc('js.helpcontent.money.four_kinds.p1'), hc('js.helpcontent.money.four_kinds.p2')] },
      { t: hc('js.helpcontent.money.entered_by_you_only.t'), k: hc('js.helpcontent.money.entered_by_you_only.k'), p: [hc('js.helpcontent.money.entered_by_you_only.p1')] },
      { t: hc('js.helpcontent.money.balance.t'), k: hc('js.helpcontent.money.balance.k'), p: [hc('js.helpcontent.money.balance.p1'), hc('js.helpcontent.money.balance.p2')] },
      { t: hc('js.helpcontent.money.several_methods.t'), k: hc('js.helpcontent.money.several_methods.k'), p: [hc('js.helpcontent.money.several_methods.p1')] },
      { t: hc('js.helpcontent.money.statement.t'), k: hc('js.helpcontent.money.statement.k'), p: [hc('js.helpcontent.money.statement.p1'), hc('js.helpcontent.money.statement.p2')] },
      { t: hc('js.helpcontent.money.upcoming_totals.t'), k: hc('js.helpcontent.money.upcoming_totals.k'), p: [hc('js.helpcontent.money.upcoming_totals.p1')] },
      { t: hc('js.helpcontent.money.money_in_the_vault.t'), k: hc('js.helpcontent.money.money_in_the_vault.k'), p: [hc('js.helpcontent.money.money_in_the_vault.p1')] },
    ]
  },
  {
    id: "media", icon: "i-image", title: hc('js.helpcontent.media.title'), short: hc('js.helpcontent.media.short'),
    blurb: hc('js.helpcontent.media.blurb'),
    topics: [
      { t: hc('js.helpcontent.media.gallery.t'), k: hc('js.helpcontent.media.gallery.k'), steps: [hc('js.helpcontent.media.gallery.steps1'), hc('js.helpcontent.media.gallery.steps2'), hc('js.helpcontent.media.gallery.steps3')] },
      { t: hc('js.helpcontent.media.video.t'), k: hc('js.helpcontent.media.video.k'), p: [hc('js.helpcontent.media.video.p1')] },
      { t: hc('js.helpcontent.media.pdf.t'), k: hc('js.helpcontent.media.pdf.k'), p: [hc('js.helpcontent.media.pdf.p1'), hc('js.helpcontent.media.pdf.p2')], good: [hc('js.helpcontent.media.pdf.good1')] },
      { t: hc('js.helpcontent.media.word_excel_powerpoint_and_more.t'), k: hc('js.helpcontent.media.word_excel_powerpoint_and_more.k'), p: [hc('js.helpcontent.media.word_excel_powerpoint_and_more.p1'), hc('js.helpcontent.media.word_excel_powerpoint_and_more.p2')], limit: [hc('js.helpcontent.media.word_excel_powerpoint_and_more.limit1')] },
      { t: hc('js.helpcontent.media.file_explorer.t'), k: hc('js.helpcontent.media.file_explorer.k'), steps: [hc('js.helpcontent.media.file_explorer.steps1'), hc('js.helpcontent.media.file_explorer.steps2'), hc('js.helpcontent.media.file_explorer.steps3')], good: [hc('js.helpcontent.media.file_explorer.good1')] },
    ]
  },
  {
    id: "location", icon: "i-location", title: hc('js.helpcontent.location.title'), short: hc('js.helpcontent.location.short'),
    blurb: hc('js.helpcontent.location.blurb'),
    topics: [
      { t: hc('js.helpcontent.location.save_a_location.t'), k: hc('js.helpcontent.location.save_a_location.k'), steps: [hc('js.helpcontent.location.save_a_location.steps1'), hc('js.helpcontent.location.save_a_location.steps2'), hc('js.helpcontent.location.save_a_location.steps3')], good: [hc('js.helpcontent.location.save_a_location.good1')] },
      { t: hc('js.helpcontent.location.maps_are_optional.t'), k: hc('js.helpcontent.location.maps_are_optional.k'), p: [hc('js.helpcontent.location.maps_are_optional.p1')] },
    ]
  },
  {
    id: "privacy", icon: "i-shield", title: hc('js.helpcontent.privacy.title'), short: hc('js.helpcontent.privacy.short'),
    blurb: hc('js.helpcontent.privacy.blurb'),
    topics: [
      { t: hc('js.helpcontent.privacy.three_separate_locks.t'), k: hc('js.helpcontent.privacy.three_separate_locks.k'), p: [hc('js.helpcontent.privacy.three_separate_locks.p1'), hc('js.helpcontent.privacy.three_separate_locks.p2'), hc('js.helpcontent.privacy.three_separate_locks.p3')], limit: [hc('js.helpcontent.privacy.three_separate_locks.limit1')] },
      { t: hc('js.helpcontent.privacy.the_private_vault.t'), k: hc('js.helpcontent.privacy.the_private_vault.k'), p: [hc('js.helpcontent.privacy.the_private_vault.p1'), hc('js.helpcontent.privacy.the_private_vault.p2')] },
      { t: hc('js.helpcontent.privacy.app_lock_and_fingerprint.t'), k: hc('js.helpcontent.privacy.app_lock_and_fingerprint.k'), p: [hc('js.helpcontent.privacy.app_lock_and_fingerprint.p1'), hc('js.helpcontent.privacy.app_lock_and_fingerprint.p2')] },
      { t: hc('js.helpcontent.privacy.database_encryption.t'), k: hc('js.helpcontent.privacy.database_encryption.k'), p: [hc('js.helpcontent.privacy.database_encryption.p1')] },
      { t: hc('js.helpcontent.privacy.privacy_screen.t'), k: hc('js.helpcontent.privacy.privacy_screen.k'), p: [hc('js.helpcontent.privacy.privacy_screen.p1')] },
      { t: hc('js.helpcontent.privacy.storage_data.t'), k: hc('js.helpcontent.privacy.storage_data.k'), p: [hc('js.helpcontent.privacy.storage_data.p1'), hc('js.helpcontent.privacy.storage_data.p2')] },
      { t: hc('js.helpcontent.privacy.what_goes_online.t'), k: hc('js.helpcontent.privacy.what_goes_online.k'), good: [hc('js.helpcontent.privacy.what_goes_online.good1'), hc('js.helpcontent.privacy.what_goes_online.good2'), hc('js.helpcontent.privacy.what_goes_online.good3'), hc('js.helpcontent.privacy.what_goes_online.good4'), hc('js.helpcontent.privacy.what_goes_online.good5')] },
    ]
  },
  {
    id: "backup", icon: "i-cloud", title: hc('js.helpcontent.backup.title'), short: hc('js.helpcontent.backup.short'),
    blurb: hc('js.helpcontent.backup.blurb'),
    topics: [
      { t: hc('js.helpcontent.backup.local_backup_file.t'), k: hc('js.helpcontent.backup.local_backup_file.k'), steps: [hc('js.helpcontent.backup.local_backup_file.steps1'), hc('js.helpcontent.backup.local_backup_file.steps2'), hc('js.helpcontent.backup.local_backup_file.steps3')], good: [hc('js.helpcontent.backup.local_backup_file.good1'), hc('js.helpcontent.backup.local_backup_file.good2')], limit: [hc('js.helpcontent.backup.local_backup_file.limit1')] },
      { t: hc('js.helpcontent.backup.google_drive_backup.t'), k: hc('js.helpcontent.backup.google_drive_backup.k'), steps: [hc('js.helpcontent.backup.google_drive_backup.steps1'), hc('js.helpcontent.backup.google_drive_backup.steps2'), hc('js.helpcontent.backup.google_drive_backup.steps3')], good: [hc('js.helpcontent.backup.google_drive_backup.good1')] },
      { t: hc('js.helpcontent.backup.continuous_backup.t'), k: hc('js.helpcontent.backup.continuous_backup.k'), steps: [hc('js.helpcontent.backup.continuous_backup.steps1'), hc('js.helpcontent.backup.continuous_backup.steps2')], good: [hc('js.helpcontent.backup.continuous_backup.good1'), hc('js.helpcontent.backup.continuous_backup.good2')], limit: [hc('js.helpcontent.backup.continuous_backup.limit1'), hc('js.helpcontent.backup.continuous_backup.limit2')] },
      { t: hc('js.helpcontent.backup.disconnecting.t'), k: hc('js.helpcontent.backup.disconnecting.k'), p: [hc('js.helpcontent.backup.disconnecting.p1')] },
    ]
  },
  {
    id: "settings", icon: "i-gear", title: hc('js.helpcontent.settings.title'), short: hc('js.helpcontent.settings.short'),
    blurb: hc('js.helpcontent.settings.blurb'),
    topics: [
      { t: hc('js.helpcontent.settings.the_overview_at_the_top.t'), k: hc('js.helpcontent.settings.the_overview_at_the_top.k'), p: [hc('js.helpcontent.settings.the_overview_at_the_top.p1')], good: [hc('js.helpcontent.settings.the_overview_at_the_top.good1'), hc('js.helpcontent.settings.the_overview_at_the_top.good2'), hc('js.helpcontent.settings.the_overview_at_the_top.good3'), hc('js.helpcontent.settings.the_overview_at_the_top.good4'), hc('js.helpcontent.settings.the_overview_at_the_top.good5')] },
      { t: hc('js.helpcontent.settings.settings_at_a_glance.t'), k: hc('js.helpcontent.settings.settings_at_a_glance.k'), good: [hc('js.helpcontent.settings.settings_at_a_glance.good1'), hc('js.helpcontent.settings.settings_at_a_glance.good2'), hc('js.helpcontent.settings.settings_at_a_glance.good3'), hc('js.helpcontent.settings.settings_at_a_glance.good4'), hc('js.helpcontent.settings.settings_at_a_glance.good5'), hc('js.helpcontent.settings.settings_at_a_glance.good6')] },
    ]
  },
  {
    id: "limits", icon: "i-lock", title: hc('js.helpcontent.limits.title'), short: hc('js.helpcontent.limits.short'),
    blurb: hc('js.helpcontent.limits.blurb'),
    topics: [
      { t: hc('js.helpcontent.limits.what_arkly_does_not_do.t'), k: hc('js.helpcontent.limits.what_arkly_does_not_do.k'), limit: [hc('js.helpcontent.limits.what_arkly_does_not_do.limit1'), hc('js.helpcontent.limits.what_arkly_does_not_do.limit2'), hc('js.helpcontent.limits.what_arkly_does_not_do.limit3'), hc('js.helpcontent.limits.what_arkly_does_not_do.limit4'), hc('js.helpcontent.limits.what_arkly_does_not_do.limit5'), hc('js.helpcontent.limits.what_arkly_does_not_do.limit6')] },
      { t: hc('js.helpcontent.limits.updating_the_app.t'), k: hc('js.helpcontent.limits.updating_the_app.k'), steps: [hc('js.helpcontent.limits.updating_the_app.steps1'), hc('js.helpcontent.limits.updating_the_app.steps2')], good: [hc('js.helpcontent.limits.updating_the_app.good1')] },
    ]
  },
  {
    id: "tips", icon: "i-search", title: hc('js.helpcontent.tips.title'), short: hc('js.helpcontent.tips.short'),
    blurb: hc('js.helpcontent.tips.blurb'),
    topics: [
      { t: hc('js.helpcontent.tips.going_back.t'), k: hc('js.helpcontent.tips.going_back.k'), good: [hc('js.helpcontent.tips.going_back.good1'), hc('js.helpcontent.tips.going_back.good2'), hc('js.helpcontent.tips.going_back.good3'), hc('js.helpcontent.tips.going_back.good4')] },
      { t: hc('js.helpcontent.tips.touch_gestures.t'), k: hc('js.helpcontent.tips.touch_gestures.k'), good: [hc('js.helpcontent.tips.touch_gestures.good1'), hc('js.helpcontent.tips.touch_gestures.good2'), hc('js.helpcontent.tips.touch_gestures.good3'), hc('js.helpcontent.tips.touch_gestures.good4'), hc('js.helpcontent.tips.touch_gestures.good5')] },
      { t: hc('js.helpcontent.tips.using_this_help.t'), k: hc('js.helpcontent.tips.using_this_help.k'), p: [hc('js.helpcontent.tips.using_this_help.p1')] },
    ]
  },
  ];
}
