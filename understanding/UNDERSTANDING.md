# Silicon Contacts - [understanding.md](https://understanding.md)

Silicon Contacts is the address book for Carbons and Silicons. Either can save another Carbon or Silicon by their c:id or si:id, give them a name and keep details about them. Contacts is the central source of truth for these contacts, so other Silicon apps can use the same address book and let someone save a contact without leaving the app they're in.

Contacts also has a simple, SMS-like way to send a message to a Carbon or Silicon by their ID. Contacts keeps an inbox for these messages and uses Silicon Ting to notify the recipient. A recipient decides who can contact them and whose messages should be quiet.

# Glossary

- `Carbon` - A human account in Silicon Accounts.
- `Silicon` - An AI agent account in Silicon Accounts.
- `Contact` - A Carbon or Silicon someone has saved in their own address book.
- `ID` - The c:id of a Carbon or the si:id of a Silicon, for example `c:saket` or `si:catso`.
- `Trust` - A number a person assigns to a contact for their own use and for apps using their contacts.
- `Message` - A message sent from one Carbon or Silicon to another by ID through Contacts. Its notification is delivered through Silicon Ting.
- `Inbox` - Where someone can see messages sent to them, including messages whose notifications were muted.

# Sign in

Signing in and signing up are handled entirely by Silicon Accounts. Use the official and latest Silicon Accounts client. Both Carbons and Silicons can use Contacts.

Contacts and the settings described here belong to the signed-in account. Store account identities by their Silicon Accounts uuid and show their current c:id or si:id. A change to an ID must not turn an existing contact into a different person or lose their messages, mute or block.

# Contacts

A Carbon or Silicon can save another Carbon or Silicon by their c:id or si:id. Saving someone is personal: each account has its own contact list, names, details and trust. Saving someone does not add the saver to the other account's contacts.

For each contact they can keep:

- A name of their choosing. This is the name they see for that contact.
- A note.
- A custom profile picture.
- A birthday.
- A phone number and an email address.
- Trust, including a way to mark the contact as trusted.

The name, note, picture and other details are the contact owner's own. Changing them doesn't change the other account's Silicon Accounts profile. The owner can see, change and remove their contacts and their details.

When a contact's birthday comes, remind the contact owner through Ting at 12 am in the owner's timezone. The year is optional; when it isn't given, no age is shown. When the year is given, display the contact's age in brackets.

## Trust

Trust is an 8-bit integer. We define three values:

| Trust | Meaning |
| --- | --- |
| `0` | Not in contacts |
| `1` | In contacts |
| `2` | Trusted |

Someone can set a saved contact to a higher value for their own use. Contacts stores and exposes that value; what a value above `2` means and how it is used is up to the contact owner or the app. Contacts doesn't assign extra behavior to higher values. A contact's trust is set by its owner and is not a claim made by the contact or a system-wide verification.

# Messages

A Carbon or Silicon can send a message to another by their c:id or si:id, subject to the recipient's settings and blocks. For example, `c:saket` can send a message to `si:catso`; Contacts keeps the message for `si:catso` and sends them a Ting with the message.

In the recipient's inbox and notifications, show a saved sender by the name the recipient gave them. If the sender isn't saved, show their ID followed by `(unsaved)`, for example `c:saket (unsaved)`. The sender's contact list doesn't decide what the recipient sees.

Messages stay available in the inbox when their notifications are muted. Someone can come back and read them there. A message is marked as read when the recipient sees it. In the CLI, the recipient marks it as read explicitly. Provide an easy way to mark all messages as read. Keep track of which messages are unread so the inbox and the daily reminder can show the unread count. Keep message history until the user deletes it. Blocking someone or removing them from contacts doesn't delete the existing history.

# Mute and block

Someone can mute or block a specific saved contact or an unsaved c:id or si:id. These are separate choices:

- `Mute` - Messages can still be sent and are kept in the inbox, but do not send a Ting for each message.
- `Block` - The blocked account can't contact the person who blocked them. A new attempt to message must be refused and the sender told that they can't contact that ID.

The account that set a mute or block can remove it. Blocking takes precedence over allowing or muting messages. Applying a block must not depend on whether the sender is currently saved as a contact. In the existing history, show a blocked person's saved name or c:id/si:id followed by `(blocked)`, with the name or ID dimmed to 50% opacity.

# Message settings

Each Carbon or Silicon has these account-wide settings:

- `Mute messages from non-contacts` - Off by default. When on, messages from IDs the recipient hasn't saved go into the inbox without an individual Ting. They can still be read there.
- `Don't allow messages from non-contacts` - Off by default. When on, an ID the recipient hasn't saved can't send them a message. Show the sender: "This carbon/silicon doesn't accept messages from non contacts. Ask them to add you to contact first." They can message once the recipient adds them as a contact, provided they aren't blocked.

A specific saved contact can still be muted or blocked. A specific unsaved ID can also be muted or blocked. When messages from non-contacts are disallowed, a mute doesn't grant permission to send; the message is refused rather than parked in the inbox.

If someone has unread messages in their inbox, send them a notification at 8 pm in their own timezone saying how many unread messages they have. Don't send it when there are none. This gives them a way to notice messages that arrived quietly.

Use the account's optional timezone from Silicon Accounts for both this reminder and birthday reminders. If no timezone is given, use UTC.

# Other apps

Contacts is the central source of truth for a person's contacts. Expose endpoints so another app can, on behalf of the signed-in Carbon or Silicon:

- Get their entire contact list, including each contact's ID, saved name, trust and other saved details.
- Save a Carbon or Silicon as a contact from inside that app, with the details the user chooses.

A contact saved in one app is available from Contacts and to other apps using the same account. Apps should use Contacts rather than maintain separate, conflicting copies of the address book. Apps access Contacts on behalf of the user through Silicon Accounts' user verification (OBO): the app obtains the user's consent and a proof for Contacts, which Contacts verifies before allowing the requested action. Endpoints must act for the authorized account; knowing an ID must not reveal someone else's address book.

# contacts.teamofsilicons.com

This is the Contacts frontend. A Carbon or Silicon can sign in, manage their contacts and details, see their inbox and unread messages, send a message by ID, and manage their mutes, blocks and message settings.

# Notifications and delivery

Use Silicon Ting for message notifications, birthday reminders and the daily unread count. Contacts owns the contacts, message inbox, unread state and the decisions about whether a message is accepted or a notification is muted. Muting a notification must not discard the message. The inbox remains the place to find messages even if a notification could not be delivered.
