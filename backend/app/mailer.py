"""Transactional email over generic SMTP (spec 003). Without SMTP_HOST the message is logged (local dev)."""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

log = logging.getLogger("yacha.mailer")


def configured() -> bool:
    return bool(os.environ.get("SMTP_HOST", "").strip())


def send(to: str, subject: str, body: str) -> None:
    """Blocking send; call it from a background task. Never raises: failures are logged."""
    if not configured():
        log.warning("SMTP_HOST not set; email to %s not sent.\nSubject: %s\n\n%s", to, subject, body)
        return
    message = EmailMessage()
    message["From"] = os.environ.get("SMTP_FROM", "").strip() or os.environ.get("SMTP_USER", "")
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    host = os.environ["SMTP_HOST"].strip()
    port = int(os.environ.get("SMTP_PORT", "587"))
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=15, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(host, port, timeout=15)
            server.starttls(context=ssl.create_default_context())
        with server:
            user = os.environ.get("SMTP_USER", "").strip()
            if user:
                server.login(user, os.environ.get("SMTP_PASSWORD", ""))
            server.send_message(message)
    except (OSError, smtplib.SMTPException):
        log.exception("Could not send email to %s", to)
