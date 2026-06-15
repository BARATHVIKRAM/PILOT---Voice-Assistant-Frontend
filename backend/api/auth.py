from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel, EmailStr
from datetime import datetime, timedelta
import asyncio
import logging

from db.engine import get_db
from db.models import User
from core.security import hash_password, verify_password, create_token, gen_otp

router = APIRouter()
logger = logging.getLogger("pilot.api.auth")


class SignupReq(BaseModel):
    name: str; email: EmailStr; password: str; role: str = "developer"

class LoginReq(BaseModel):
    email: EmailStr; password: str

class OtpVerifyReq(BaseModel):
    email: EmailStr; otp: str

class OtpSendReq(BaseModel):
    email: EmailStr


@router.post("/signup")
async def signup(req: SignupReq, db: AsyncSession = Depends(get_db)):
    exists = (await db.execute(select(User).where(User.email == req.email))).scalar_one_or_none()
    if exists:
        if exists.is_active:
            raise HTTPException(400, "Email already registered. Please sign in.")
        # Not yet active — refresh OTP and resend
        otp = gen_otp()
        exists.otp = otp
        exists.otp_expiry = datetime.utcnow() + timedelta(minutes=10)
        exists.hashed_pw = hash_password(req.password)
        exists.role = req.role
        await db.commit()
        await _send_otp(req.email, otp)
        return {"message": "OTP resent", "email": req.email}
    otp = gen_otp()
    user = User(name=req.name, email=req.email, hashed_pw=hash_password(req.password),
                role=req.role, otp=otp, otp_expiry=datetime.utcnow() + timedelta(minutes=10))
    db.add(user)
    await db.commit()
    await _send_otp(req.email, otp)
    return {"message": "OTP sent", "email": req.email}


@router.post("/send-otp")
async def send_otp(req: OtpSendReq, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.email == req.email))).scalar_one_or_none()
    if not user:
        raise HTTPException(404, "User not found")
    otp = gen_otp()
    user.otp = otp
    user.otp_expiry = datetime.utcnow() + timedelta(minutes=10)
    await db.commit()
    await _send_otp(req.email, otp)
    return {"message": "OTP resent"}


@router.post("/verify-otp")
async def verify_otp(req: OtpVerifyReq, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.email == req.email))).scalar_one_or_none()
    if not user:
        raise HTTPException(404, "User not found")
    if user.otp != req.otp:
        raise HTTPException(400, "Invalid OTP")
    if user.otp_expiry and datetime.utcnow() > user.otp_expiry:
        raise HTTPException(400, "OTP expired")
    user.is_active = True
    user.otp = None
    await db.commit()
    token = create_token({"sub": str(user.id), "email": user.email, "role": user.role})
    # Check voice enrollment status
    from db.models import VoiceEnrollment
    ve = (await db.execute(
        select(VoiceEnrollment).where(
            VoiceEnrollment.user_id == user.id,
            VoiceEnrollment.status == "ready"
        )
    )).scalar_one_or_none()
    return {"access_token": token, "token_type": "bearer",
            "voice_enrolled": ve is not None,
            "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}


@router.post("/login")
async def login(req: LoginReq, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.email == req.email))).scalar_one_or_none()
    if not user or not verify_password(req.password, user.hashed_pw):
        raise HTTPException(401, "Invalid credentials")
    if not user.is_active:
        raise HTTPException(403, "Account not verified — check your email for OTP")
    token = create_token({"sub": str(user.id), "email": user.email, "role": user.role})
    from db.models import VoiceEnrollment
    ve = (await db.execute(
        select(VoiceEnrollment).where(
            VoiceEnrollment.user_id == user.id,
            VoiceEnrollment.status == "ready"
        )
    )).scalar_one_or_none()
    return {"access_token": token, "token_type": "bearer",
            "voice_enrolled": ve is not None,
            "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role}}


async def _send_otp(email: str, otp: str):
    from core.config import settings
    # Only log at DEBUG level — never print OTP to console in production
    logger.debug(f"OTP generated for {email}")

    if not settings.SMTP_USER or not settings.SMTP_PASS:
        # No SMTP configured — raise clear error so operator knows to configure it
        logger.error(
            "SMTP not configured. Set SMTP_USER and SMTP_PASS in backend/.env\n"
            "Gmail: use an App Password from myaccount.google.com/security"
        )
        raise RuntimeError("Email service not configured. Please contact your administrator.")

    try:
        import smtplib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText

        msg = MIMEMultipart("alternative")
        msg["Subject"] = "PILOT — Your verification code"
        msg["From"]    = settings.SMTP_USER
        msg["To"]      = email

        html = f"""
        <div style="font-family:sans-serif;max-width:480px;margin:40px auto;background:#0A0A0F;
                    color:#E8E8F0;border-radius:12px;padding:2rem;border:1px solid rgba(108,99,255,0.2)">
          <div style="font-size:1.5rem;font-weight:700;color:#6C63FF;margin-bottom:0.5rem">⬡ PILOT</div>
          <p style="color:#8888AA;margin-bottom:1.5rem">Your verification code:</p>
          <div style="font-size:2.5rem;font-weight:700;letter-spacing:0.4em;
                      color:#fff;background:#1A1A26;border-radius:8px;
                      padding:1rem;text-align:center;margin-bottom:1.5rem">
            {otp}
          </div>
          <p style="color:#555570;font-size:0.82rem">Expires in 10 minutes. Do not share this code.</p>
        </div>
        """
        msg.attach(MIMEText(html, "html"))

        await asyncio.to_thread(
            _smtp_send, settings.SMTP_HOST, settings.SMTP_PORT,
            settings.SMTP_USER, settings.SMTP_PASS, email, msg
        )
        logger.info(f"OTP email sent to {email}")

    except Exception as e:
        logger.error(f"SMTP send failed: {e} — OTP is in terminal above")


def _smtp_send(host, port, user, password, to, msg):
    import smtplib
    with smtplib.SMTP(host, port, timeout=10) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(user, password)
        server.sendmail(user, to, msg.as_string())
