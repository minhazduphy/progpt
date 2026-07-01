"""Shared API dependencies.

`get_current_user` is a stub for now: it resolves a single dev user (creating it and
seeding the master profile on first use, and backfilling it for pre-existing rows).
When Phase-0 Google auth lands, only this function changes — routes already depend on
it, so they get real auth for free.
"""
from __future__ import annotations

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..models import Profile, User
from ..seed_profile import MASTER_PROFILE, PROFILE_HEADLINE, PROFILE_SKILLS

DEV_EMAIL = "dev@atlas.local"


def _new_profile(user_id) -> Profile:
    return Profile(
        user_id=user_id,
        headline=PROFILE_HEADLINE,
        summary=MASTER_PROFILE["summary"],
        skills=PROFILE_SKILLS,
        data=MASTER_PROFILE,  # full résumé — source of truth for tailoring
    )


async def get_current_user(session: AsyncSession = Depends(get_session)) -> User:
    user = await session.scalar(select(User).where(User.email == DEV_EMAIL))
    if user is None:
        user = User(email=DEV_EMAIL, name=MASTER_PROFILE["name"])
        session.add(user)
        await session.flush()
        session.add(_new_profile(user.id))
        await session.commit()
        await session.refresh(user)
        return user

    # Backfill the full master profile for dev users seeded before it existed.
    profile = await session.scalar(select(Profile).where(Profile.user_id == user.id))
    if profile is None:
        session.add(_new_profile(user.id))
        await session.commit()
    elif not profile.data:
        profile.headline = PROFILE_HEADLINE
        profile.summary = MASTER_PROFILE["summary"]
        profile.skills = PROFILE_SKILLS
        profile.data = MASTER_PROFILE
        await session.commit()
    return user
