import os
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

_database = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_database.close()
os.environ.setdefault("DATABASE_URL", "sqlite:///" + _database.name.replace("\\", "/"))

import main  # noqa: E402
from models import Accommodation, Base, Landlord  # noqa: E402


class AdminRoomTitleTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine)
        with self.sessions() as db:
            owner = Landlord(full_name="Test owner", email="room-title@example.test", phone="0712345678", password_hash="unused", active=True, created_at="2026-10-01T00:00:00Z")
            db.add(owner)
            db.flush()
            room = Accommodation(landlord_id=owner.id, title="Makwela resistance", campus="Test campus", area="Center", description="Room", is_available=True, is_approved=True, created_at="2026-10-01T00:00:00Z")
            db.add(room)
            db.commit()
            self.room_id = room.id

        def get_test_db():
            with self.sessions() as db:
                yield db

        self.previous_override = main.app.dependency_overrides.get(main.get_db)
        main.app.dependency_overrides[main.get_db] = get_test_db
        self.client = TestClient(main.app)
        self.headers = {"X-Lecturer-Pin": main.LECTURER_PIN}

    def tearDown(self):
        if self.previous_override is None:
            main.app.dependency_overrides.pop(main.get_db, None)
        else:
            main.app.dependency_overrides[main.get_db] = self.previous_override
        self.client.close()
        self.engine.dispose()

    def test_admin_can_correct_public_room_name(self):
        path = f"/admin/market-rooms/{self.room_id}/title"
        self.assertNotEqual(self.client.patch(path, json={"title": "Makwela Residence"}).status_code, 200)
        for title in ("   ", "x" * 181):
            self.assertEqual(self.client.patch(path, json={"title": title}, headers=self.headers).status_code, 422)
        self.assertEqual(self.client.patch("/admin/market-rooms/999999/title", json={"title": "Missing"}, headers=self.headers).status_code, 404)
        response = self.client.patch(path, json={"title": "  Makwela Residence  "}, headers=self.headers)
        self.assertEqual(response.json(), {"ok": True, "title": "Makwela Residence"})
        public_room = next(room for room in self.client.get("/marketing/listings").json() if room["id"] == self.room_id)
        self.assertEqual(public_room["title"], "Makwela Residence")
        with self.sessions() as db:
            self.assertTrue(db.get(Accommodation, self.room_id).is_approved)
