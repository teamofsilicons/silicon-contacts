//! Pair-bound admission checks against one recipient’s saved contacts.
use super::{App, Error, Result};
use axum::{Json, extract::State, http::HeaderMap};
use serde::Deserialize;
use serde_json::{Value, json};
use silicon_accounts_client::types::ProofKind;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ShareCheck {
    recipient: String,
    sender: String,
}

pub(crate) async fn share_check(
    State(app): State<App>,
    headers: HeaderMap,
    Json(pair): Json<ShareCheck>,
) -> Result<Json<Value>> {
    saved_sender(&app, &headers, &pair, "briefcase", "briefcase.share.check").await
}

pub(crate) async fn dm_check(
    State(app): State<App>,
    headers: HeaderMap,
    Json(pair): Json<ShareCheck>,
) -> Result<Json<Value>> {
    saved_sender(&app, &headers, &pair, "dm", "dm.contact.check").await
}

async fn saved_sender(
    app: &App,
    headers: &HeaderMap,
    pair: &ShareCheck,
    issuer: &str,
    scope: &str,
) -> Result<Json<Value>> {
    let token = headers
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Proof "))
        .filter(|s| !s.is_empty() && s.len() <= 512)
        .ok_or_else(|| {
            Error::new(
                401,
                "proof_required",
                "Use an App verification proof for this contact check.",
            )
        })?;
    let recipient = account_uuid(&pair.recipient)?;
    let sender = account_uuid(&pair.sender)?;
    let verification = app.app().verify_proof(token).await?;
    let valid = verification.valid().is_some_and(|p| {
        p.kind == ProofKind::AppVerification
            && p.user.is_none()
            && p.issuing_app.app_id == issuer
            && p.receiving_app.app_id == app.config.app_id
            && p.scopes.iter().any(|s| s == scope)
            && p.scopes.contains(&format!("recipient:{recipient}"))
            && p.scopes.contains(&format!("sender:{sender}"))
    });
    if !valid {
        return Err(Error::new(
            403,
            "share_check_denied",
            "This proof does not authorize this contact check.",
        ));
    }
    let saved: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM contacts WHERE owner=$1 AND peer=$2)")
            .bind(recipient)
            .bind(sender)
            .fetch_one(&app.db)
            .await?;
    Ok(Json(json!({ "saved": saved })))
}

// Briefcase can still resolve case-sensitive account keys from before the UUID migration.
fn account_uuid(value: &str) -> Result<&str> {
    let legacy =
        (3..=32).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_alphanumeric());
    let standard = value.len() == 36
        && uuid::Uuid::parse_str(value).is_ok_and(|uuid| uuid.hyphenated().to_string() == value);
    if legacy || standard {
        Ok(value)
    } else {
        Err(Error::new(
            422,
            "invalid_account",
            "Use permanent Accounts identifiers for the recipient and sender.",
        ))
    }
}
