//! Checks one sender against the saved contacts of a restricted Briefcase recipient.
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
    let token = headers
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Proof "))
        .filter(|s| !s.is_empty() && s.len() <= 512)
        .ok_or_else(|| {
            Error::new(
                401,
                "proof_required",
                "Use a Briefcase App verification proof.",
            )
        })?;
    let recipient = canonical_uuid(&pair.recipient)?;
    let sender = canonical_uuid(&pair.sender)?;
    let verification = app.app().verify_proof(token).await?;
    let valid = verification.valid().is_some_and(|p| {
        p.kind == ProofKind::AppVerification
            && p.user.is_none()
            && p.issuing_app.app_id == "briefcase"
            && p.receiving_app.app_id == app.config.app_id
            && p.scopes.iter().any(|s| s == "briefcase.share.check")
            && p.scopes.contains(&format!("recipient:{recipient}"))
            && p.scopes.contains(&format!("sender:{sender}"))
    });
    if !valid {
        return Err(Error::new(
            403,
            "share_check_denied",
            "This proof does not authorize this Briefcase share check.",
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

fn canonical_uuid(value: &str) -> Result<String> {
    uuid::Uuid::parse_str(value)
        .map(|uuid| uuid.to_string())
        .map_err(|_| {
            Error::new(
                422,
                "invalid_account",
                "Use permanent Accounts UUIDs for the recipient and sender.",
            )
        })
}
