use super::*;

pub const KINDS: [&str; 4] = [
    "message.received",
    "message.sent",
    "birthday.reminded",
    "inbox.unread",
];

pub fn type_name(app_id: &str, kind: &str) -> Result<String> {
    let name = match kind {
        "message.received" => "messageReceived",
        "message.sent" => "messageSent",
        "birthday.reminded" => "birthdayReminded",
        "inbox.unread" => "inboxUnread",
        _ => return Err(internal()),
    };
    Ok(format!("{app_id}.{name}"))
}

pub fn definition(app_id: &str, kind: &str) -> Result<Value> {
    let (description, properties, required) = match kind {
        "message.received" => (
            "A Carbon or Silicon sent you a message.",
            json!({"message_id":{"type":"string","minLength":1},"sender":{"type":"string","minLength":1},"sender_label":{"type":"string"},"body":{"type":"string","minLength":1}}),
            json!(["message_id", "sender", "sender_label", "body"]),
        ),
        "message.sent" => (
            "Contacts accepted your message. Confirmation for the initiating session only.",
            json!({"message_id":{"type":"string","minLength":1},"recipient":{"type":"string","minLength":1},"status":{"type":"string","enum":["accepted"]}}),
            json!(["message_id", "recipient", "status"]),
        ),
        "birthday.reminded" => (
            "A saved contact has a birthday today.",
            json!({"contact":{"type":"string","minLength":1},"name":{"type":"string"},"age":{"type":["integer","null"]},"body":{"type":"string"},"date":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}}),
            json!(["contact", "name", "age", "body", "date"]),
        ),
        "inbox.unread" => (
            "Your daily unread message count.",
            json!({"unread":{"type":"integer","minimum":1},"body":{"type":"string"},"date":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}}),
            json!(["unread", "body", "date"]),
        ),
        _ => return Err(internal()),
    };
    Ok(json!({
        "type":type_name(app_id,kind)?, "description":description,
        "schema":{"type":"object","properties":properties,"required":required,"additionalProperties":false}
    }))
}

/// Freeze the recipient broadcast or a separate, explicitly targeted sender
/// confirmation. Recipient notifications never inherit the initiating session.
pub fn prepare(
    app: &App,
    kind: &str,
    recipient: &str,
    key: &str,
    payload: &mut Value,
) -> Result<bool> {
    if payload["notification"].is_null() {
        let mut data = payload.clone();
        let session_id = if kind == "message.sent" {
            Some(
                data.as_object_mut()
                    .ok_or_else(internal)?
                    .remove("session_id")
                    .ok_or_else(internal)?,
            )
        } else {
            None
        };
        payload["notification"] = json!({
            "type":type_name(&app.config.app_id,kind)?,"for":recipient,
            "key":key,"data":data,
            "metadata":{"url":format!("{}/inbox",app.config.pages_url)}
        });
        if let Some(session_id) = session_id {
            payload["notification"]["session_id"] = session_id;
        }
    } else if payload["notification"]["type"] == format!("{}.{kind}", app.config.app_id) {
        // Keep the original for reconciliation. Reusing its key prevents a
        // second acceptance while Ting's 14-day idempotency receipt is alive.
        payload["legacy_notification"] = payload["notification"].clone();
        payload["notification"]["type"] = type_name(&app.config.app_id, kind)?.into();
    } else {
        return Ok(false);
    }
    if kind == "message.received" {
        payload["notification"]["from"] =
            string(&payload["notification"]["data"], "sender")?.into();
    }
    Ok(true)
}

/// Legacy sends may have succeeded before Contacts lost the response. Query
/// app-owned history before resubmitting. Ting 0.4 rejects legacy type names
/// even as query filters, so page by recipient and match the original locally.
pub async fn legacy_accepted(app: &App, original: &Value) -> Result<bool> {
    let proof = crate::worker::proof(app, "tings.read").await?;
    let mut query = json!({"app_id":app.config.app_id,"for":original["for"],"limit":100});
    let mut cursors = std::collections::HashSet::new();
    for _ in 0..100 {
        let response = app
            .http
            .post(format!("{}/v1/sent/query", app.config.ting_url))
            .bearer_auth(&proof)
            .json(&query)
            .send()
            .await?;
        if !response.status().is_success() {
            crate::worker::forget(app, "tings.read");
            return Err(Error::new(
                503,
                "ting_legacy_lookup_pending",
                "Could not reconcile the original Ting notification.",
            ));
        }
        let page: Value = response.json().await?;
        let items = page["items"].as_array().ok_or_else(internal)?;
        for item in items {
            if item["key"] != original["key"] {
                continue;
            }
            let response = app
                .http
                .post(format!("{}/v1/sent/query", app.config.ting_url))
                .bearer_auth(&proof)
                .json(&json!({"app_id":app.config.app_id,"id":string(item,"id")?}))
                .send()
                .await?;
            if !response.status().is_success() {
                crate::worker::forget(app, "tings.read");
                return Err(Error::new(
                    503,
                    "ting_legacy_lookup_pending",
                    "Could not verify the original Ting notification.",
                ));
            }
            let accepted: Value = response.json().await?;
            if ["type", "for", "key", "data", "metadata"]
                .iter()
                .all(|field| accepted[field] == original[field])
            {
                return Ok(true);
            }
            return Err(Error::new(
                503,
                "ting_legacy_review_required",
                "The accepted notification differs from the saved request.",
            ));
        }
        match page.get("next_cursor") {
            None | Some(Value::Null) => return Ok(false),
            Some(Value::String(cursor)) if !cursor.is_empty() && cursors.insert(cursor.clone()) => {
                query["cursor"] = cursor.clone().into();
            }
            _ => break,
        }
    }
    Err(Error::new(
        503,
        "ting_legacy_lookup_pending",
        "Legacy history could not be fully checked; the notification was not resent.",
    ))
}
