# Contacts redesign

Last updated: 2027-01-02

A design exploration of Contacts, built as a working copy. It is not the live website: nothing in `web/` or the backend changes here, and nothing in this folder is deployed.

![A contact](screens/contact.jpg)

## See it

Needs Node.js 24 or newer, nothing else. No sign-in and no real data:

```sh
node test/run.mjs --people --open
```

On Windows, double-click `Open example.cmd`. It opens http://127.0.0.1:4122 with made-up people and starts fresh each time.

To use it with your own contacts, `node server.mjs --open` needs a registered Interface at developers.teamofsilicons.com that uses the app `silicon-contacts`, allows public clients, and has the redirect address `http://127.0.0.1:4121/auth/callback`. Its ID goes in `config.json`. No secret is needed. Saving, blocking and sending there are real.

## What changed

- **One sidebar for everything.** People, groups and the inbox are tabs over one list, with one search for names, notes, IDs and message text.
- **Home** shows what is new and what is due. With nothing new, it shows the people, what is coming up and your profile.
- **A contact** leads with who it is, your note and one main action. Details, groups and reminders are lines below. Trust, notifications and what they see of you are together under Access.
- **Introduce** puts two faces side by side with the message already written. Nothing is sent until Send, and it goes to both.
- **Groups, profiles and reminders** are new. See below for what they need.
- **DM, Ring and Briefcase** are one click from a contact.

| | |
| --- | --- |
| ![Home](screens/home.jpg) | ![Introduce](screens/introduce.jpg) |
| ![A group](screens/group.jpg) | ![A profile](screens/profile.jpg) |

## What is real, and what the service doesn't have yet

| Part | Where it lives |
| --- | --- |
| Contacts, notes, trust, mute, block, inbox | The Contacts service, as before |
| Messages to a group, introductions, sent details | Real Contacts messages, one to each member |
| Reminders that go to others too | A real Contacts message to each of them at that time |
| Groups, your profile and who sees it, your reminders | This computer only: `.data/mine-<account>.json` |

Contacts has no place for groups, profiles or a Carbon's own reminders yet, so no one else can open a profile.
Reminders ring while Contacts is running, as a Windows notice under the name Windows PowerShell. If the computer was off, they wait on the Reminders page. One meant for others is never sent late by itself: it asks first.

Who sees a detail on a profile: a choice for one contact beats a choice for a group, which beats the level (Everyone, Contacts, Trusted, Private). Hidden beats visible. Someone blocked sees nothing.

To become part of Contacts, groups, profiles with visibility, and reminders each need a place in the backend. The pages need rebuilding in `web/` with React and Silicon UI.

## How it speaks

- Labels are nouns. Buttons say what happens: "Save contact", "Set for tomorrow, 09:00".
- State the fact. No questions, no narration, no reassurance.
- One helper line at most, and only if it changes a decision.
- An error says what happened, then what to do: "Not saved. Contacts isn't running on this computer. Open it, then try again."
- 24-hour times, dates like 14 June. Carbons and Silicons, by those names.

## How it looks

- One lead on each page: who this is, then one main action. Everything else is quieter.
- Lines instead of boxes. A box is only for something that needs an answer now.
- Empty details are small "+ Email" chips, not empty fields.

## Files

- **`server.mjs`** serves the pages, signs you in, renews the sign-in, and passes `/v1` calls to Contacts. Tokens stay in `.data/`, never in the page or in git.
- **`mine.mjs`** keeps groups, your profile and reminders, and rings the reminders.
- **`public/`** is what you see: `data.js` loads and saves, `mine.js` has the rules for groups, visibility and reminders, `app.js` draws, `app.css` is the look.
- **`test/`** has a stand-in for Accounts and Contacts with example people (`node test/run.mjs`), `flows.js` and `flows2.js`, which try every action there, and `mine.mjs` for the reminder clock (`node test/mine.mjs`).

The typeface is Allo, under the SIL Open Font License 1.1. Its licence is in `web/public/fonts/allo-OFL.txt`.
