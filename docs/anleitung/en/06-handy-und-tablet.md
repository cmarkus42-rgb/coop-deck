<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# Phone and tablet

Through a separate access you reach the deck from a phone or tablet: you see what is waiting, answer questions with a tap or with your own text, deliver photos and audio a session has asked for, and read the artifacts of your projects.

## Setting up

1. Open **Settings**, section **Phone**, and turn the access on.
2. The access listens on this machine only. A forwarder with HTTPS in your own network brings it to the device, for example `tailscale serve`. Without HTTPS the browser on the phone does not release the microphone.
3. Enter the address under which the device reaches the access, and choose **Apply**.
4. Copy the address shown, open it on the device and add it to the home screen.

The address contains the key. Whoever knows it can deliver and answer questions. **New key** makes the old address invalid. Above it you see when the access was last used and from which device (for example “iPhone · Safari”); an attempt with a wrong key does not count. If you see a device you do not know, or a time when it was not you, make a new key.

## What the page shows

At the top you switch between **Inbox**, **Sessions** and **Artifacts**.

- **What is waiting for you:** questions with their options to tap, sessions that are done or waiting, notes to tick off. You can write or dictate your own text for a question: as an addition to the option you tap, or on its own with **Send text only**. A question without options you answer this way with **Send answer**. Questions about sensitive settings you confirm only at the deck.
- **Photos and audio:** requests from sessions. You record or choose from the library, write or dictate a note if you like and send. Without a request you can deliver something to a project on your own.
- **Artifacts:** roadmap, project sheet, documents, handovers and reviews of your projects, for reading only. In the roadmap, done and dropped items are hidden at first; tapping an item opens it with description, acceptance and latest note. Free artifacts, web pages and other project files do not appear here, because they are foreign content. On a tablet the reading area is wider.
- **Sessions:** the running sessions of your projects. Tap one to see its screen as text, refreshed every three seconds. This is following only: nothing goes from this page into the session. Keep in mind that everything visible in the terminal reaches this device, including what an agent has just read from a file.

**Dictate** records until you tap **Stop dictation**. The computer turns the audio into text (dictation must be set up for this, see [Dictation and reading aloud](08-diktat-und-vorlesen.md)) and appends it to the field. You check it there; nothing is sent until you press the button. The audio is deleted afterwards.

Nothing from the device is typed into a session. Your own text for a question ends up in a file next to the question (`.coop/fragen/<id>.antwort.md`), a note on a delivery in a file as well. The session receives only the chosen option and the path, never the text itself. It reads what is there as a message from you, not as a command.

## How a session asks for something

The session calls `coop anfordern "<what it needs>"`. The request appears in the inbox and on the device. Your delivery then lies in the project under `.coop/`, and the session receives a line with the path. Audio is also turned into text locally if dictation is set up (see [Dictation and reading aloud](08-diktat-und-vorlesen.md)).
