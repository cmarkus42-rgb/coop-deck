# Dictation and reading aloud

Both run locally: no audio leaves the machine.

## Dictation

It needs `whisper-cli` and `ffmpeg` on your path and a Whisper model (a file `ggml-….bin`). Enter the path to the model under **{{ui.einstellungen}}**, section **{{ui.einst.b.stimme}}**.

- **{{ui.diktat}}** in the header or ⌘⇧D starts and ends the recording.
- The text goes into the text field the cursor is in, otherwise into the active session. The button names the target.
- This includes fields in an artifact or web page on the right, such as an answer in a questionnaire: click into it, then dictate. The button then says “the field in …” with the tab's title, and the text appears at the cursor as if you had typed it. ⌘⇧D and ⌘⇧H work while the cursor is there, too.
- A field counts only if you chose it yourself: by clicking the field or its label, or with Tab. A click elsewhere in the page is not enough, and a field you cannot see never counts. If a page puts the cursor into a field on its own, even after you clicked one of its buttons, dictation keeps going to the session. Password and number fields never receive dictation.
- The deck does not paste the clipboard into a page by itself, not even with the voice command. Paste there with ⌘V.
- If the cursor has left the field by the time the text is ready, it does not go to the session but appears as a message.
- With the artifact area detached, the main window records and the text goes into the field over there. The window that was in front last counts: ⌘⇧D in the artifact window dictates into its field, a click on **{{ui.diktat}}** in the main window into that window's target.
- The first time, the system asks for permission to use the microphone.

## Listening

**{{ui.zuhoeren.aus}}** in the header or ⌘⇧H keeps the microphone open. The deck notices pauses: after a good second of silence, what you said becomes text and appears in the input. It is submitted only with “send” or the Enter key.

- Next to the button you see where the text goes. The target is fixed when a sentence begins: if you switch tabs afterwards, it still ends up in the right session.
- Switch it off: click again, ⌘⇧H, ⌘⇧D, or say “microphone off”.
- While the session waits for an approval, listening types nothing into it, not even “send”. The sentence appears as a message. To approve on purpose, say “Deck, send” or use the keyboard. This applies as soon as the CLI has reported its question, usually at the same moment. With pi and in terminals without a CLI there is no such lock.
- While the deck is reading aloud, only a word that ends it counts, such as “stop” or “enough”. With speakers the microphone hears the voice as well; interrupting works better with headphones.
- Under **{{ui.einst.b.stimme}}** you can have every sentence submitted right away.

## Pinning a session

What you say goes to the focused session. To keep one session as the target while you look at other tabs or projects, pin it: click the target next to the microphone, say “pin session”, or use the entry in the command palette. The same way unpins it. The pinned session carries a mark in its tab; when it ends, the focus applies again. Submitting with the remote control goes to it too.

A text field in a dialog always comes first. Other text fields receive what you say when the cursor is in them and no session is pinned.

## Voice commands

Short commands apply to dictation and listening when you say them on their own. Within a sentence they stay text.

| Say | Effect |
|---|---|
| “send”, “submit” | submit the input |
| “clear” | clear the input |
| “new line” | line break without submitting |
| “copy”, “paste” | copy the selection, paste the clipboard |
| “scroll up”, “scroll down”, “scroll to top”, “scroll to bottom” | scroll |
| “next session”, “previous session”, “next tab”, “previous tab” | switch |
| “pin session”, “unpin session” | hold or release the target |
| “microphone off” | stop listening |

All of these also work with “Deck, …” in front, as do “Deck, switch to session …” and “Deck, project …” with a name and “Deck, open the inbox”. If you only want that form, switch the short commands off under **{{ui.einst.b.stimme}}**. The German words (“senden”, “löschen”, “neue Zeile” …) apply alongside.

## Reading aloud

Under **{{ui.einst.b.stimme}}** you turn reading aloud on and off; the checkbox takes effect at once, and turning it off stops what is being read. Read aloud are notes and questions of the session you have in front of you, everything a session reports with `coop melden`, and what it says with `coop sagen` (see below).

- Without further settings the voice of the system speaks (`say` on macOS, `espeak-ng` on Linux).
- For a Piper voice, enter the path of an `.onnx` file. If a pronunciation table lies next to the model, it is used.
- The deck plays the voice itself. While listening, the microphone filters it out, so a normally spoken “stop” ends the announcement.
- Set the volume with the slider. **{{ui.einst.sprechProbe}}** plays a sentence as a test.

## Sessions speak

With listening and reading aloud you can work without looking at the screen: you speak into the deck, and the session answers by voice. The deck does not read the screen for this. The session itself says what matters, with `coop sagen "<text>"`, in short sentences and without code, paths or IDs. The written text in the terminal stays complete.

- Under **{{ui.einst.sagen}}** you choose how much is spoken: **{{ui.einst.sagen.knapp}}** (default), **{{ui.einst.sagen.alles}}** or **{{ui.einst.sagen.aus}}**. With “everything relevant” the session speaks in prose instead of lists, at most four or five sentences at a time, announces longer steps before taking them, and asks whether you want to hear long lists or rather look at them.
- It is spoken only when reading aloud is on, and only by the session voice currently goes to: the pinned one, otherwise the one in front. The others stay silent and keep working.
- Several announcements in a row wait for each other instead of interrupting. “stop” while listening, or turning reading aloud off, also ends the waiting ones.
- The rule is in a session's briefing. If you change reading aloud or the level, restart the session so that it knows.

## Remote control

A Bluetooth remote can trigger dictation, sending and paging through sessions and tabs. For this you enter a program that reports the keys under **{{ui.einst.b.stimme}}** and assign the keys.
