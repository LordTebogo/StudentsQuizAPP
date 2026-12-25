"""
SQLAlchemy models for the quiz + video-lesson app.

This mirrors the SQLite schema the app used to run on (see the old
init_db() in main.py), translated to Postgres via SQLAlchemy. A few
storage-related columns changed meaning now that files live in Cloudinary
instead of on local disk:

  - Question.image_filename  -> Question.image_url   (full Cloudinary/URL)
  - LessonQuestion.image_filename -> LessonQuestion.image_url
  - Lesson.video_filename     -> Lesson.video_url     (full Cloudinary URL)

Everything else (field names, table shapes) matches the old app closely so
the FastAPI endpoints — and therefore the existing frontend, which just
reads whatever URL the API gives it — need minimal changes.
"""

from sqlalchemy import (
    BigInteger, LargeBinary,
    Boolean,
    CheckConstraint,
    Column,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship, deferred

from database import Base


class AppTrafficActivity(Base):
    """One anonymous browser's activity in an hour; no account or page data."""
    __tablename__ = "app_traffic_activity"
    __table_args__ = (UniqueConstraint("visitor_hash", "hour", name="app_traffic_visitor_hour"),)

    id = Column(Integer, primary_key=True)
    visitor_hash = Column(String(64), nullable=False, index=True)
    hour = Column(String(25), nullable=False, index=True)
    first_seen = Column(String(27), nullable=False)
    last_seen = Column(String(27), nullable=False, index=True)


# ---------------------------------------------------------------------------
# Lecturer accounts and module permissions
# ---------------------------------------------------------------------------

class Lecturer(Base):
    __tablename__ = "lecturers"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, nullable=False, unique=True, index=True)
    phone = Column(String)
    institution = Column(String)
    bio = Column(Text)
    profile_image_url = Column(Text)
    password_hash = Column(String, nullable=False)
    approved = Column(Boolean, nullable=False, default=False)
    active = Column(Boolean, nullable=False, default=True)
    module_limit = Column(Integer, nullable=False, default=1)
    created_at = Column(String, nullable=False)

    modules = relationship("LecturerModule", back_populates="lecturer", cascade="all, delete-orphan")
    quizzes = relationship("Quiz", back_populates="lecturer")
    lessons = relationship("Lesson", back_populates="lecturer")
    quiz_builder_drafts = relationship("LecturerQuizDraft", back_populates="lecturer", cascade="all, delete-orphan")


class LecturerModule(Base):
    __tablename__ = "lecturer_modules"
    __table_args__ = (UniqueConstraint("lecturer_id", "module_code", name="lecturer_module_unique"),)

    id = Column(Integer, primary_key=True)
    lecturer_id = Column(Integer, ForeignKey("lecturers.id"), nullable=False, index=True)
    module_code = Column(String, nullable=False, index=True)

    lecturer = relationship("Lecturer", back_populates="modules")


class LecturerQuizDraft(Base):
    """An unpublished quiz being assembled in the lecturer quiz builder."""
    __tablename__ = "lecturer_quiz_drafts"

    id = Column(Integer, primary_key=True, index=True)
    lecturer_id = Column(Integer, ForeignKey("lecturers.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    module_code = Column(String, nullable=False, default="")
    topic = Column(String, nullable=False, default="")
    assessment_type = Column(String, nullable=False, default="quiz")
    questions_json = Column(Text, nullable=False, default="[]")
    is_fun = Column(Boolean, nullable=False, default=False)
    fun_level = Column(String, nullable=False, default="starter")
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=False)

    lecturer = relationship("Lecturer", back_populates="quiz_builder_drafts")


class Student(Base):
    __tablename__ = "students"

    id = Column(Integer, primary_key=True, index=True)
    student_number = Column(String, nullable=False, unique=True, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, nullable=False, unique=True, index=True)
    phone = Column(String)
    institution = Column(String)
    bio = Column(Text)
    profile_image_url = Column(Text)
    password_hash = Column(String, nullable=False)
    approved = Column(Boolean, nullable=False, default=False)
    active = Column(Boolean, nullable=False, default=True)
    premium_video = Column(Boolean, nullable=False, default=False)
    premium_until = Column(String)
    premium_lifetime = Column(Boolean, nullable=False, default=False)
    module_selection_completed = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)

    modules = relationship("StudentModule", back_populates="student", cascade="all, delete-orphan")


class StudentModule(Base):
    __tablename__ = "student_modules"
    __table_args__ = (UniqueConstraint("student_id", "module_code", name="student_module_unique"),)
    id = Column(Integer, primary_key=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    module_code = Column(String, nullable=False, index=True)
    student = relationship("Student", back_populates="modules")


class PremiumPayment(Base):
    __tablename__ = "premium_payments"

    id = Column(Integer, primary_key=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    merchant_reference = Column(String, nullable=False, unique=True, index=True)
    payu_reference = Column(String, unique=True)
    ozow_payment_id = Column(String, unique=True)
    checkout_url = Column(Text)
    provider = Column(String, nullable=False, default="payu")
    plan = Column(String, nullable=False)
    amount_cents = Column(Integer, nullable=False)
    status = Column(String, nullable=False, default="pending")
    created_at = Column(String, nullable=False)
    confirmed_at = Column(String)


class SupportPayment(Base):
    __tablename__ = "support_payments"

    id = Column(Integer, primary_key=True)
    merchant_reference = Column(String, nullable=False, unique=True, index=True)
    ozow_payment_id = Column(String, unique=True)
    provider = Column(String, nullable=False, default="ozow")
    email = Column(String, nullable=False)
    amount_cents = Column(Integer, nullable=False)
    checkout_url = Column(Text)
    status = Column(String, nullable=False, default="pending")
    created_at = Column(String, nullable=False)
    confirmed_at = Column(String)


class DirectMessage(Base):
    """Private messages between students, lecturers and the administrator."""
    __tablename__ = "direct_messages"

    id = Column(Integer, primary_key=True, index=True)
    sender_type = Column(String, nullable=False)      # student, lecturer, admin
    sender_id = Column(Integer, nullable=True)
    recipient_type = Column(String, nullable=False)   # student or lecturer
    recipient_id = Column(Integer, nullable=False, index=True)
    content = Column(Text, nullable=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    delivered_at = Column(String, nullable=True)
    read_at = Column(String)
    created_at = Column(String, nullable=False)

    media = relationship("DirectMessageMedia", uselist=False, lazy="joined", cascade="all, delete-orphan")


class DirectMessageMedia(Base):
    """Inbox queries fetch attachment metadata without loading the binary column."""
    __tablename__ = "direct_message_media"

    id = Column(String(40), primary_key=True)
    message_id = Column(Integer, ForeignKey("direct_messages.id", ondelete="CASCADE"), nullable=False, unique=True)
    kind = Column(String(12), nullable=False)
    mime_type = Column(String(40), nullable=False)
    expires_at = Column(BigInteger, index=True)
    data = deferred(Column(LargeBinary, nullable=False))


class ChatPin(Base):
    """A private, account-specific pinned conversation or group."""
    __tablename__ = "chat_pins"
    __table_args__ = (UniqueConstraint("owner_type", "owner_id", "peer_type", "peer_id", name="chat_pin_unique"),)

    id = Column(Integer, primary_key=True)
    owner_type = Column(String(16), nullable=False)
    owner_id = Column(Integer, nullable=False)
    peer_type = Column(String(16), nullable=False)
    peer_id = Column(Integer, nullable=False)
    pinned_at = Column(String, nullable=False)


class ChatGroup(Base):
    """A private learning chat with membership controlled by its group admins."""
    __tablename__ = "chat_groups"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), nullable=False)
    module_code = Column(String(64), nullable=False, default="", index=True)
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=False)
    members = relationship("ChatGroupMember", back_populates="group", cascade="all, delete-orphan")
    messages = relationship("ChatGroupMessage", back_populates="group", cascade="all, delete-orphan")


class ChatGroupMember(Base):
    """A student, lecturer or platform admin who can read a group."""
    __tablename__ = "chat_group_members"
    __table_args__ = (UniqueConstraint("group_id", "member_type", "member_id", name="chat_group_member_unique"),)

    id = Column(Integer, primary_key=True)
    group_id = Column(Integer, ForeignKey("chat_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    member_type = Column(String(16), nullable=False)
    member_id = Column(Integer, nullable=False, default=0)
    is_admin = Column(Boolean, nullable=False, default=False)
    joined_at = Column(String, nullable=False)
    group = relationship("ChatGroup", back_populates="members")


class ChatGroupMessage(Base):
    """Message history for a private learning group."""
    __tablename__ = "chat_group_messages"

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("chat_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_type = Column(String(16), nullable=False)
    sender_id = Column(Integer, nullable=True)
    content = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)
    group = relationship("ChatGroup", back_populates="messages")


class PushSubscription(Base):
    """A browser/device push subscription belonging to one student account."""
    __tablename__ = "push_subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    endpoint = Column(Text, nullable=False, unique=True)
    subscription_json = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class AndroidPushToken(Base):
    """Firebase registration token for a signed-in Android student device."""
    __tablename__ = "android_push_tokens"

    id = Column(Integer, primary_key=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(Text, nullable=False, unique=True)
    created_at = Column(String, nullable=False)


class LecturerPushSubscription(Base):
    """A tutor's opted-in browser push endpoint."""
    __tablename__ = "lecturer_push_subscriptions"

    id = Column(Integer, primary_key=True)
    lecturer_id = Column(Integer, ForeignKey("lecturers.id", ondelete="CASCADE"), nullable=False, index=True)
    endpoint = Column(Text, nullable=False, unique=True)
    subscription_json = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class LecturerAndroidPushToken(Base):
    """Firebase registration for a tutor's signed-in device."""
    __tablename__ = "lecturer_android_push_tokens"

    id = Column(Integer, primary_key=True)
    lecturer_id = Column(Integer, ForeignKey("lecturers.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(Text, nullable=False, unique=True)
    created_at = Column(String, nullable=False)


# ---------------------------------------------------------------------------
# Campus marketing: landlord-owned student accommodation listings
# ---------------------------------------------------------------------------

class MarketPushSubscription(Base):
    """An opted-in market account's device; separate from legacy learner rows."""
    __tablename__ = "market_push_subscriptions"
    id = Column(Integer, primary_key=True)
    landlord_id = Column(Integer, ForeignKey("landlords.id", ondelete="CASCADE"), nullable=False, index=True)
    endpoint = Column(Text, nullable=False, unique=True)
    subscription_json = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class Vacancy(Base):
    """An opening managed by the admin and shown on the public careers page."""
    __tablename__ = "vacancies"
    id = Column(Integer, primary_key=True)
    title = Column(String(160), nullable=False)
    summary = Column(Text, nullable=False)
    details = Column(Text, nullable=False)
    is_open = Column(Boolean, nullable=False, default=True)
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=False)


class Landlord(Base):
    __tablename__ = "landlords"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    business_name = Column(String)
    provider_type = Column(String, nullable=False, default="residence")
    email = Column(String, nullable=False, unique=True, index=True)
    phone = Column(String, nullable=False)
    profile_image_url = Column(Text)
    password_hash = Column(String, nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(String, nullable=False)
    linked_student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), unique=True, index=True)
    linked_lecturer_id = Column(Integer, ForeignKey("lecturers.id", ondelete="CASCADE"), unique=True, index=True)
    linked_student = relationship("Student", foreign_keys=[linked_student_id])
    linked_lecturer = relationship("Lecturer", foreign_keys=[linked_lecturer_id])


class Accommodation(Base):
    __tablename__ = "accommodations"

    id = Column(Integer, primary_key=True, index=True)
    landlord_id = Column(Integer, ForeignKey("landlords.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    campus = Column(String, nullable=False)
    area = Column(String, nullable=False)
    monthly_rent = Column(Integer)
    bedrooms = Column(String)
    description = Column(Text, nullable=False)
    contact = Column(String)
    private_landlord_contact = Column(String(160))
    show_contact = Column(Boolean, nullable=False, default=True)
    image_url = Column(Text)
    image_urls = Column(Text)
    latitude = Column(Float)
    longitude = Column(Float)
    show_coordinates = Column(Boolean, nullable=False, default=True)
    pending_latitude = Column(Float)
    pending_longitude = Column(Float)
    is_available = Column(Boolean, nullable=False, default=True)
    booked_until = Column(String)
    is_approved = Column(Boolean, nullable=False, default=False)
    view_count = Column(Integer, nullable=False, default=0)
    rating_total = Column(Integer, nullable=False, default=0)
    rating_count = Column(Integer, nullable=False, default=0)
    created_at = Column(String, nullable=False)


class MarketAgentContactClick(Base):
    __tablename__ = "market_agent_contact_clicks"
    __table_args__ = (Index("ix_market_agent_contact_clicks_agent_time", "agent_id", "clicked_at"),)

    id = Column(Integer, primary_key=True)
    agent_id = Column(Integer, nullable=False)
    agent_name = Column(String(160), nullable=False)
    listing_id = Column(Integer, nullable=False)
    listing_title = Column(String(180), nullable=False)
    viewer_key = Column(String(64), nullable=False, index=True)
    viewer_name = Column(String(160))
    clicked_at = Column(String(32), nullable=False, index=True)


class RoomListingEmail(Base):
    """Durable delivery state for the two room-listing email notifications."""
    __tablename__ = "room_listing_emails"
    __table_args__ = (UniqueConstraint("room_id", "event", name="room_listing_email_event"),)

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("accommodations.id", ondelete="CASCADE"), nullable=False, index=True)
    event = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, default="pending", index=True)
    attempts = Column(Integer, nullable=False, default=0)
    next_attempt_at = Column(String(32), nullable=False, index=True)
    sent_at = Column(String(32))


class AccommodationComment(Base):
    __tablename__ = "accommodation_comments"

    id = Column(Integer, primary_key=True, index=True)
    accommodation_id = Column(Integer, ForeignKey("accommodations.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(Integer, ForeignKey("accommodation_comments.id", ondelete="CASCADE"), index=True)
    author_student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"), index=True)
    author_landlord_id = Column(Integer, ForeignKey("landlords.id", ondelete="SET NULL"), index=True)
    author_name = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)


class DirectMessageBlock(Base):
    """A one-way block between two private-message accounts."""
    __tablename__ = "direct_message_blocks"
    __table_args__ = (UniqueConstraint("blocker_type", "blocker_id", "blocked_type", "blocked_id", name="direct_message_block_unique"),)

    id = Column(Integer, primary_key=True)
    blocker_type = Column(String, nullable=False)
    blocker_id = Column(Integer, nullable=False, index=True)
    blocked_type = Column(String, nullable=False)
    blocked_id = Column(Integer, nullable=False, index=True)
    created_at = Column(String, nullable=False)


class MarketAdvert(Base):
    """A moderated campus advert submitted by a student or landlord."""
    __tablename__ = "market_adverts"

    id = Column(Integer, primary_key=True, index=True)
    owner_student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"), index=True)
    owner_landlord_id = Column(Integer, ForeignKey("landlords.id", ondelete="SET NULL"), index=True)
    business_name = Column(String, nullable=False)
    headline = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String, nullable=False)
    service_detail = Column(String)
    service_availability = Column(Text)
    price = Column(Integer)
    stock_quantity = Column(Integer)
    campus = Column(String)
    area = Column(String)
    latitude = Column(Float)
    longitude = Column(Float)
    show_coordinates = Column(Boolean, nullable=False, default=True)
    contact = Column(String)
    show_contact = Column(Boolean, nullable=False, default=True)
    website_url = Column(Text)
    placement = Column(String, nullable=False, default="spotlight")
    image_url = Column(Text)
    image_urls = Column(Text)
    video_url = Column(Text)
    premium_video_asset = Column(Text)
    starts_at = Column(String)
    expires_at = Column(String)
    status = Column(String, nullable=False, default="pending")
    is_featured = Column(Boolean, nullable=False, default=False)
    impressions = Column(Integer, nullable=False, default=0)
    clicks = Column(Integer, nullable=False, default=0)
    view_count = Column(Integer, nullable=False, default=0)
    rating_total = Column(Integer, nullable=False, default=0)
    rating_count = Column(Integer, nullable=False, default=0)
    created_at = Column(String, nullable=False)
    updated_at = Column(String, nullable=False)


class MarketListingReport(Base):
    __tablename__ = "market_listing_reports"
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False)
    listing_id = Column(Integer, nullable=False)
    listing_title = Column(String(180), nullable=False)
    reason = Column(String(40), nullable=False)
    details = Column(Text, nullable=False, default="")
    reporter_key = Column(String(64), nullable=False, index=True)
    status = Column(String(16), nullable=False, default="open", index=True)
    created_at = Column(String, nullable=False, index=True)
    reviewed_at = Column(String)


class MarketListingView(Base):
    __tablename__ = "market_listing_views"
    __table_args__ = (UniqueConstraint("kind", "listing_id", "viewer_key", name="market_listing_view_unique"),)
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, index=True)
    listing_id = Column(Integer, nullable=False, index=True)
    viewer_key = Column(String(80), nullable=False)
    viewed_at = Column(String, nullable=False)


class MarketListingRating(Base):
    __tablename__ = "market_listing_ratings"
    __table_args__ = (UniqueConstraint("kind", "listing_id", "student_id", name="market_listing_rating_unique"),)
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, index=True)
    listing_id = Column(Integer, nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    stars = Column(Integer, nullable=False)
    created_at = Column(String, nullable=False)


class MarketAccountRating(Base):
    __tablename__ = "market_account_ratings"
    __table_args__ = (UniqueConstraint("kind", "listing_id", "provider_id", name="market_account_rating_unique"),)
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, index=True)
    listing_id = Column(Integer, nullable=False, index=True)
    provider_id = Column(Integer, ForeignKey("landlords.id", ondelete="CASCADE"), nullable=False, index=True)
    stars = Column(Integer, nullable=False)
    created_at = Column(String, nullable=False)


class MediaFinanceEntry(Base):
    __tablename__ = "media_finance_entries"
    id = Column(Integer, primary_key=True)
    month = Column(String(7), nullable=False, index=True)
    kind = Column(String(12), nullable=False)
    category = Column(String(32), nullable=False)
    amount_cents = Column(Integer, nullable=False)
    note = Column(String(240))
    created_at = Column(String, nullable=False)


class MediaUploadEvent(Base):
    __tablename__ = "media_upload_events"
    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, index=True)
    owner_type = Column(String(16), nullable=False)
    owner_id = Column(Integer, nullable=False, index=True)
    source_bytes = Column(Integer, nullable=False)
    premium_created = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)


# ---------------------------------------------------------------------------
# Student community
# ---------------------------------------------------------------------------

class FunPost(Base):
    """A student community post or a reply to another community post."""
    __tablename__ = "fun_posts"

    id = Column(Integer, primary_key=True, index=True)
    author_student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(Integer, ForeignKey("fun_posts.id", ondelete="CASCADE"), index=True)
    content = Column(Text, nullable=False)
    image_url = Column(Text)
    video_url = Column(Text)
    premium_video_asset = Column(Text)
    sticker_code = Column(String)
    is_pinned = Column(Boolean, nullable=False, default=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)


class FunOfficialPost(Base):
    """Administrator notices shown alongside student Fun Page posts."""
    __tablename__ = "fun_official_posts"

    id = Column(Integer, primary_key=True, index=True)
    content = Column(Text, nullable=False)
    is_pinned = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)


class SrcPresident(Base):
    """A verified SRC president profile that owns the official announcement desk."""
    __tablename__ = "src_presidents"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    party_name = Column(String, nullable=False)
    email = Column(String, nullable=False, unique=True, index=True)
    phone = Column(String)
    profile_image_url = Column(Text)
    password_hash = Column(String, nullable=False)
    approved = Column(Boolean, nullable=False, default=False)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(String, nullable=False)


class ComradePost(Base):
    __tablename__ = "comrade_posts"
    id = Column(Integer, primary_key=True, index=True)
    src_president_id = Column(Integer, ForeignKey("src_presidents.id"), index=True)
    party_name = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class ComradeReply(Base):
    __tablename__ = "comrade_replies"
    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("comrade_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_key = Column(String, index=True)
    content = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


class ComradeSrcReply(Base):
    __tablename__ = "comrade_src_replies"
    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("comrade_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    src_president_id = Column(Integer, ForeignKey("src_presidents.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_key = Column(String, index=True)
    party_name = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)


# ---------------------------------------------------------------------------
# Quizzes
# ---------------------------------------------------------------------------

class LiveClassroom(Base):
    __tablename__ = "live_classrooms"

    id = Column(Integer, primary_key=True)
    room_code = Column(String(32), nullable=False, unique=True, index=True)
    module_code = Column(String, nullable=False, index=True)
    lecturer_id = Column(Integer, ForeignKey("lecturers.id"), nullable=False, index=True)
    allow_guests = Column(Boolean, nullable=False, default=False)
    created_at = Column(String, nullable=False)


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    module_code = Column(String, nullable=False, default="GENERAL", index=True)
    topic = Column(String, nullable=False, default="")
    assessment_type = Column(String, nullable=False, default="quiz")
    lecturer_id = Column(Integer, ForeignKey("lecturers.id"), index=True)
    is_fun = Column(Boolean, nullable=False, default=False)
    fun_level = Column(String, nullable=False, default="starter")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(String, nullable=False)  # ISO-8601 UTC string, e.g. "...Z"

    questions = relationship(
        "Question", back_populates="quiz",
        cascade="all, delete-orphan", order_by="Question.q_order",
    )
    submissions = relationship(
        "Submission", back_populates="quiz", cascade="all, delete-orphan",
    )
    drafts = relationship(
        "QuizDraft", back_populates="quiz", cascade="all, delete-orphan",
    )
    lecturer = relationship("Lecturer", back_populates="quizzes")


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint("type IN ('mcq', 'short', 'long')", name="question_type_check"),
    )

    id = Column(Integer, primary_key=True, index=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    q_order = Column(Integer, nullable=False)
    type = Column(String, nullable=False)
    question = Column(Text, nullable=False)
    options_json = Column(Text)          # JSON-encoded list, only for mcq
    correct_answer = Column(Text)        # used for mcq / short, NULL for long
    marks = Column(Float, nullable=False)
    image_url = Column(Text)             # Cloudinary (or other) URL, optional
    explanation = Column(Text)
    similar_question = Column(Text)
    similar_options_json = Column(Text)
    similar_correct_answer = Column(Text)
    # Optional interlude shown as its own page immediately before this
    # question in a Fun Quiz.
    reading_title = Column(Text)
    reading_text = Column(Text)
    reading_image_url = Column(Text)

    quiz = relationship("Quiz", back_populates="questions")
    answers = relationship(
        "Answer", back_populates="question", cascade="all, delete-orphan",
    )


class Submission(Base):
    __tablename__ = "submissions"

    id = Column(Integer, primary_key=True, index=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    student_id = Column(String, nullable=False, index=True)
    student_name = Column(String, nullable=False)
    submitted_at = Column(String, nullable=False)
    total_score = Column(Float, nullable=False, default=0)
    max_score = Column(Float, nullable=False, default=0)
    fully_marked = Column(Boolean, nullable=False, default=False)

    quiz = relationship("Quiz", back_populates="submissions")
    answers = relationship(
        "Answer", back_populates="submission", cascade="all, delete-orphan",
    )


class QuizDraft(Base):
    """A student's server-side, resumable quiz attempt."""
    __tablename__ = "quiz_drafts"
    __table_args__ = (UniqueConstraint("quiz_id", "student_id", name="quiz_draft_student_unique"),)

    id = Column(Integer, primary_key=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    answers_json = Column(Text, nullable=False, default="[]")
    current_question = Column(Integer, nullable=False, default=0)
    updated_at = Column(String, nullable=False)

    quiz = relationship("Quiz", back_populates="drafts")


class Answer(Base):
    __tablename__ = "answers"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("submissions.id"), nullable=False)
    question_id = Column(Integer, ForeignKey("questions.id"), nullable=False)
    answer_text = Column(Text)
    awarded_marks = Column(Float)
    suggestion = Column(Text, nullable=True)
    marked = Column(Boolean, nullable=False, default=False)

    submission = relationship("Submission", back_populates="answers")
    question = relationship("Question", back_populates="answers")


# ---------------------------------------------------------------------------
# Video lessons
# ---------------------------------------------------------------------------

class Lesson(Base):
    __tablename__ = "lessons"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(Text)
    module_code = Column(String, nullable=False, default="GENERAL", index=True)
    topic = Column(String, nullable=False, default="")
    lecturer_id = Column(Integer, ForeignKey("lecturers.id"), index=True)
    video_url = Column(Text, nullable=False)  # Cloudinary secure video URL
    premium_video_asset = Column(Text)
    created_at = Column(String, nullable=False)

    questions = relationship(
        "LessonQuestion", back_populates="lesson",
        cascade="all, delete-orphan", order_by="LessonQuestion.q_order",
    )
    submissions = relationship(
        "LessonSubmission", back_populates="lesson", cascade="all, delete-orphan",
    )
    comments = relationship(
        "LessonComment", back_populates="lesson", cascade="all, delete-orphan",
    )
    lecturer = relationship("Lecturer", back_populates="lessons")


class LessonQuestion(Base):
    __tablename__ = "lesson_questions"
    __table_args__ = (
        CheckConstraint("type IN ('mcq', 'short', 'long')", name="lesson_question_type_check"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    q_order = Column(Integer, nullable=False)
    type = Column(String, nullable=False)
    question = Column(Text, nullable=False)
    options_json = Column(Text)
    correct_answer = Column(Text)
    marks = Column(Float, nullable=False)
    image_url = Column(Text)

    lesson = relationship("Lesson", back_populates="questions")
    answers = relationship(
        "LessonAnswer", back_populates="question", cascade="all, delete-orphan",
    )

class LessonSubmission(Base):
    __tablename__ = "lesson_submissions"

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    student_id = Column(String, nullable=False, index=True)
    student_name = Column(String, nullable=False)
    submitted_at = Column(String, nullable=False)
    total_score = Column(Float, nullable=False, default=0)
    max_score = Column(Float, nullable=False, default=0)
    fully_marked = Column(Boolean, nullable=False, default=False)

    lesson = relationship("Lesson", back_populates="submissions")
    answers = relationship(
        "LessonAnswer", back_populates="submission", cascade="all, delete-orphan",
    )


class LessonView(Base):
    """Aggregated viewing activity for one student and one lesson video."""
    __tablename__ = "lesson_views"
    __table_args__ = (UniqueConstraint("lesson_id", "student_account_id", name="lesson_student_view_unique"),)

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    student_account_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    first_viewed_at = Column(String, nullable=False)
    last_viewed_at = Column(String, nullable=False)
    view_count = Column(Integer, nullable=False, default=1)

class LessonAnswer(Base):
    __tablename__ = "lesson_answers"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("lesson_submissions.id"), nullable=False)
    question_id = Column(Integer, ForeignKey("lesson_questions.id"), nullable=False)
    answer_text = Column(Text)
    awarded_marks = Column(Float)
    marked = Column(Boolean, nullable=False, default=False)

    submission = relationship("LessonSubmission", back_populates="answers")
    question = relationship("LessonQuestion", back_populates="answers")


class LessonComment(Base):
    __tablename__ = "lesson_comments"

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    author_student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"), index=True)
    parent_id = Column(Integer, ForeignKey("lesson_comments.id", ondelete="CASCADE"), index=True)
    author_name = Column(String, nullable=False)
    is_lecturer = Column(Boolean, nullable=False, default=False)
    is_official = Column(Boolean, nullable=False, default=False)
    is_pinned = Column(Boolean, nullable=False, default=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    comment_text = Column(Text, nullable=False)
    created_at = Column(String, nullable=False)

    lesson = relationship("Lesson", back_populates="comments")


class PasswordResetCode(Base):
    """One-time, hashed password-reset codes for learners and tutors.

    Codes are stored hashed (never in plain text) and expire quickly. A single
    row records which account type the code belongs to so a learner code can
    never be redeemed against a tutor account.
    """

    __tablename__ = "password_reset_codes"

    id = Column(Integer, primary_key=True, index=True)
    account_type = Column(String, nullable=False)  # "student" | "lecturer"
    account_id = Column(Integer, nullable=False, index=True)
    email = Column(String, nullable=False, index=True)
    code_hash = Column(String, nullable=False)
    failed_attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(String, nullable=False)
    used_at = Column(String, nullable=True)
    created_at = Column(String, nullable=False)
    requested_ip = Column(String, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "account_type IN ('student','lecturer','landlord','src')",
            name="ck_password_reset_account_type",
        ),
    )
