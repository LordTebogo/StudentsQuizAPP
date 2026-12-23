import os,tempfile,unittest
from io import BytesIO
from PIL import Image
from unittest.mock import patch
os.environ['DATABASE_URL']='sqlite:///'+tempfile.mktemp(suffix='.db').replace('\\','/')
os.environ['SMTP_HOST']=''
from fastapi.testclient import TestClient
import main
import direct_message_media as media_store
from models import Student,Lecturer,Landlord,DirectMessage,DirectMessageMedia,LecturerModule,StudentModule
class ChatConversationsTest(unittest.TestCase):
 def setUp(self):
  self.client=TestClient(main.app)
  with main.SessionLocal() as db:
   common=dict(active=True,password_hash='unused',created_at='2026-11-03')
   a=Student(student_number=self._testMethodName,full_name='Learner',email=self._testMethodName+'@example.test',approved=True,profile_image_url='https://example.test/learner.png',**common)
   b=Lecturer(full_name='Tutor',email=self._testMethodName+'-tutor@example.test',approved=True,profile_image_url='https://example.test/tutor.png',**common)
   c=Landlord(full_name='Provider',email=self._testMethodName+'-provider@example.test',phone='0',profile_image_url='https://example.test/provider.png',**common)
   db.add_all([a,b,c]);db.commit();self.a,self.b,self.c=a.id,b.id,c.id
   rows=[DirectMessage(sender_type='lecturer',sender_id=b.id,recipient_type='student',recipient_id=a.id,content='One',created_at='2026-11-03T10:00:00Z'),DirectMessage(sender_type='admin',sender_id=None,recipient_type='student',recipient_id=a.id,content='Two',created_at='2026-11-03T11:00:00Z'),DirectMessage(sender_type='student',sender_id=a.id,recipient_type='lecturer',recipient_id=b.id,content='Anonymous',is_anonymous=True,created_at='2026-11-03T12:00:00Z')]
   db.add_all(rows);db.commit();self.messages=[r.id for r in rows]
  self.sh={'X-Student-Token':main._issue_student_token(self.a)};self.lh={'X-Lecturer-Token':main._issue_lecturer_token(self.b)}
 def test_list_is_unread_until_only_the_open_conversation_is_marked(self):
  rows=self.client.get('/student/messages',headers=self.sh).json()
  tutor=next(r for r in rows if r['id']==self.messages[0]);self.assertEqual(tutor['peer_name'],'Tutor');self.assertEqual(tutor['peer_image_url'],'https://example.test/tutor.png');self.assertFalse(tutor['is_outgoing']);self.assertTrue(tutor['unread'])
  self.assertEqual(self.client.get('/student/messages/unread',headers=self.sh).json()['count'],2)
  read=self.client.post('/student/messages/read',headers=self.sh,json={'message_ids':[self.messages[0],self.messages[2]]})
  self.assertEqual(read.json()['read_count'],1);self.assertEqual(self.client.get('/student/messages/unread',headers=self.sh).json()['count'],1)
 def test_sidebar_summary_keeps_names_and_unread_counts_without_full_message_bodies(self):
  response=self.client.get('/student/messages?summary=true',headers=self.sh)
  self.assertEqual(response.status_code,200,response.text)
  rows=response.json();self.assertEqual(len(rows),2)
  tutor=next(r for r in rows if r['peer_name']=='Tutor')
  self.assertEqual(tutor['unread_count'],1)
  self.assertNotIn('read_at',tutor)
  self.assertLessEqual(len(tutor['content']),100)
  self.assertEqual(self.client.get('/student/messages?summary=true').status_code,401)
 def test_anonymous_incoming_has_no_profile_or_contact_identity(self):
  row=next(r for r in self.client.get('/lecturer/messages',headers=self.lh).json() if r['id']==self.messages[2])
  self.assertIsNone(row['sender_id']);self.assertIsNone(row['peer_id']);self.assertIsNone(row['sender_image_url']);self.assertIsNone(row['peer_image_url']);self.assertEqual(row['peer_name'],'Anonymous student')
  read=self.client.post('/lecturer/messages/read',headers=self.lh,json={'message_ids':self.messages});self.assertEqual(read.json()['read_count'],1)
 def test_read_endpoint_auth_and_ownership_boundaries(self):
  self.assertEqual(self.client.post('/student/messages/read',json={'message_ids':self.messages}).status_code,401)
  with main.SessionLocal() as db:
   other=Student(student_number=self._testMethodName+'-other',full_name='Other',email=self._testMethodName+'-other@example.test',password_hash='unused',active=True,approved=True,created_at='2026-11-03');db.add(other);db.commit();headers={'X-Student-Token':main._issue_student_token(other.id)}
  self.assertEqual(self.client.post('/student/messages/read',headers=headers,json={'message_ids':self.messages}).json()['read_count'],0)
 def test_market_profile_and_direction_are_consistent(self):
  with main.SessionLocal() as db:
   row=DirectMessage(sender_type='student',sender_id=self.a,recipient_type='landlord',recipient_id=self.c,content='Hello provider',created_at='2026-11-03');db.add(row);db.commit();mid=row.id
  row=next(r for r in self.client.get('/marketing/provider/messages',headers={'X-Landlord-Token':main._issue_landlord_token(self.c)}).json() if r['id']==mid)
  self.assertEqual(row['peer_image_url'],'https://example.test/learner.png');self.assertEqual(row['peer_name'],'Learner');self.assertFalse(row['is_outgoing'])
  summary=self.client.get('/marketing/provider/messages?summary=true',headers={'X-Landlord-Token':main._issue_landlord_token(self.c)})
  self.assertEqual(summary.status_code,200,summary.text)
  peer=next(r for r in summary.json() if r['peer_name']=='Learner')
  self.assertEqual(peer['unread_count'],1)
  self.assertNotIn('read_at',peer)
 def test_admin_review_does_not_offer_a_false_personal_thread(self):
  with main.SessionLocal() as db:
   row=db.get(DirectMessage,self.messages[0]);data=main._message_dict(db,row,'admin',None);self.assertTrue(data['review_only']);self.assertFalse(data['unread']);self.assertIn('Tutor',data['peer_name']);self.assertIn('Learner',data['peer_name'])

 def test_market_read_items_supports_anonymous_and_respects_account_ownership(self):
  with main.SessionLocal() as db:
   row=DirectMessage(sender_type='student',sender_id=self.a,recipient_type='landlord',recipient_id=self.c,content='Anonymous market enquiry',is_anonymous=True,created_at='2026-11-03');db.add(row);db.commit();mid=row.id
  headers={'X-Landlord-Token':main._issue_landlord_token(self.c)}
  self.assertEqual(self.client.post('/marketing/provider/messages/read-items',json={'message_ids':[mid]}).status_code,401)
  response=self.client.post('/marketing/provider/messages/read-items',headers=headers,json={'message_ids':[mid]+self.messages})
  self.assertEqual(response.json()['read_count'],1)
  with main.SessionLocal() as db:
   self.assertIsNone(db.get(DirectMessage,self.messages[0]).read_at)
  summary=self.client.get('/marketing/provider/messages?summary=true',headers=headers).json()
  anonymous=next(r for r in summary if r['id']==mid)
  self.assertIsNone(anonymous['peer_id']);self.assertIsNone(anonymous['sender_id'])

 def test_tutor_can_reply_to_admin_and_market_but_cannot_bypass_learner_module_access(self):
  for kind,person in [('admin',0),('landlord',self.c)]:
   response=self.client.post('/lecturer/messages',headers=self.lh,json={'recipient_type':kind,'recipient_id':person,'content':'Reply from tutor'})
   self.assertEqual(response.status_code,200,response.text)
  response=self.client.post('/lecturer/messages',headers=self.lh,json={'recipient_type':'student','recipient_id':self.a,'content':'Not assigned'})
  self.assertEqual(response.status_code,403)


class ChatMediaTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        key = self.id().split(".")[-1]
        fields = dict(active=True, approved=True, password_hash="unused", created_at="2026-11-03")
        with main.SessionLocal() as db:
            student = Student(student_number=key, full_name="Sender", email=f"{key}@example.test", **fields)
            other = Student(student_number=key+"-other", full_name="Other", email=f"{key}-other@example.test", **fields)
            tutor = Lecturer(full_name="Tutor", email=f"{key}-tutor@example.test", **fields)
            db.add_all([student, other, tutor])
            db.flush()
            db.add_all([StudentModule(student_id=student.id, module_code=key.upper()),
                        LecturerModule(lecturer_id=tutor.id, module_code=key.upper())])
            self.sender, self.outsider, self.recipient = student.id, other.id, tutor.id
            db.commit()
        self.student_headers = {"X-Student-Token": main._issue_student_token(self.sender)}
        self.tutor_headers = {"X-Lecturer-Token": main._issue_lecturer_token(self.recipient)}
        self.outsider_headers = {"X-Student-Token": main._issue_student_token(self.outsider)}

    def send(self, *, video=False, anonymous=False):
        fmt = "video/mp4" if video else "audio/mp4"
        data = b"\x00\x00\x00\x18ftypisom\x00\x00\x00\x00"
        response = self.client.post("/student/messages/media",
            params={"recipient_type":"lecturer", "recipient_id":self.recipient,
                    "kind":"video" if video else "voice", "is_anonymous":anonymous},
            headers={**self.student_headers, "Content-Type":fmt}, content=data)
        self.assertEqual(response.status_code, 200, response.text)
        sent = response.json()
        self.addCleanup(self.remove_media_fixture, sent["media"]["id"])
        return sent, data

    def remove_media_fixture(self, media_id):
        with main.SessionLocal.begin() as db:
            attachment = db.get(DirectMessageMedia, media_id)
            if attachment:
                db.delete(db.get(DirectMessage, attachment.message_id))

    def test_timer_begins_with_recipient_and_expired_media_are_purged(self):
        sent, payload = self.send()
        media = sent["media"]
        self.assertEqual(media["kind"], "voice")
        self.assertIsNone(media["expires_at"])
        path = f"/student/messages/media/{media['id']}/open"
        tutor_path = path.replace("/student/", "/lecturer/")
        self.assertEqual(self.client.post(path, headers=self.outsider_headers).status_code, 404)
        preview = self.client.post(path, headers=self.student_headers)
        self.assertEqual(preview.content, payload)
        self.assertNotIn("X-Message-Media-Ttl-Ms", preview.headers)
        self.client.post("/lecturer/messages/read", headers=self.tutor_headers, json={"message_ids":[sent["id"]]})
        initial = self.client.get("/lecturer/messages", headers=self.tutor_headers).json()[0]
        self.assertIsNone(initial["media"]["expires_at"])
        start = media_store.now_ms()
        with patch.object(media_store, "now_ms", return_value=start):
            viewed = self.client.post(tutor_path, headers=self.tutor_headers)
        self.assertEqual(viewed.content, payload)
        self.assertEqual(viewed.headers["Cache-Control"], "private, no-store")
        duration = media_store.MEDIA_LIFETIME_MS
        self.assertEqual(int(viewed.headers["X-Message-Media-Ttl-Ms"]), duration)
        with patch.object(media_store, "now_ms", return_value=start+1):
            again = self.client.post(tutor_path, headers=self.tutor_headers)
            self.assertEqual(int(again.headers["X-Message-Media-Ttl-Ms"]), duration-1)
        with patch.object(media_store, "now_ms", return_value=start+duration):
            self.assertEqual(self.client.post(tutor_path, headers=self.tutor_headers).status_code, 404)
            self.assertEqual(self.client.get("/lecturer/messages", headers=self.tutor_headers).json(), [])
            self.assertEqual(self.client.get("/student/messages?summary=true", headers=self.student_headers).json(), [])
            self.assertEqual(media_store.purge_expired_media(main.SessionLocal), 1)
        with main.SessionLocal() as db:
            self.assertIsNone(db.get(DirectMessage, sent["id"]))
            self.assertIsNone(db.get(DirectMessageMedia, media["id"]))

    def test_anonymous_video_and_upload_boundaries(self):
        sent, payload = self.send(video=True, anonymous=True)
        incoming = self.client.get("/lecturer/messages", headers=self.tutor_headers).json()[0]
        self.assertIsNone(incoming["sender_id"])
        self.assertIsNone(incoming["sender_image_url"])
        self.assertEqual(incoming["media"]["kind"], "video")
        self.assertEqual(self.client.post(
            f"/lecturer/messages/media/{sent['media']['id']}/open", headers=self.tutor_headers).content, payload)
        args = {"recipient_type":"lecturer", "recipient_id":self.recipient, "kind":"video"}
        headers = {**self.student_headers,"Content-Type":"video/mp4"}
        for headers_, data_, expected in [
            (headers, b"wrong format", 415),
            (headers, b"x" * (media_store.MEDIA_LIMITS["video"]+1), 413),
            ({**self.outsider_headers, "Content-Type":"video/mp4"}, payload, 403),
        ]:
            response = self.client.post("/student/messages/media", params=args, headers=headers_, content=data_)
            self.assertEqual(response.status_code, expected, response.text)


    def test_photo_requires_a_jpeg_and_expires_after_recipient_open(self):
        buffer = BytesIO()
        Image.new("RGB", (4, 3), (128, 32, 64)).save(buffer, format="JPEG")
        data = buffer.getvalue()
        params = {"recipient_type": "lecturer", "recipient_id": self.recipient, "kind": "image"}
        headers = {**self.student_headers, "Content-Type": "image/jpeg"}
        bad = self.client.post("/student/messages/media", params=params, headers=headers,
                               content=b"\xff\xd8\xffnot really a JPEG")
        self.assertEqual(bad.status_code, 415)
        sent = self.client.post("/student/messages/media", params=params, headers=headers, content=data)
        self.assertEqual(sent.status_code, 200, sent.text)
        message = sent.json()
        self.assertEqual(message["content"], "Photo")
        self.assertEqual(message["media"]["kind"], "image")
        self.assertIsNone(message["media"]["expires_at"])
        media_id = message["media"]["id"]
        self.addCleanup(self.remove_media_fixture, media_id)
        self.assertEqual(self.client.post(f"/student/messages/media/{media_id}/open",
                                         headers=self.outsider_headers).status_code, 404)
        sender = self.client.post(f"/student/messages/media/{media_id}/open", headers=self.student_headers)
        self.assertNotIn("X-Message-Media-Ttl-Ms", sender.headers)
        begin = media_store.now_ms()
        url = f"/lecturer/messages/media/{media_id}/open"
        with patch.object(media_store, "now_ms", return_value=begin):
            opened = self.client.post(url, headers=self.tutor_headers)
        self.assertEqual(opened.content, data)
        self.assertEqual(opened.headers["Content-Type"], "image/jpeg")
        self.assertEqual(opened.headers["Cache-Control"], "private, no-store")
        self.assertEqual(int(opened.headers["X-Message-Media-Ttl-Ms"]), media_store.MEDIA_LIFETIME_MS)
        with patch.object(media_store, "now_ms", return_value=begin + media_store.MEDIA_LIFETIME_MS):
            self.assertEqual(self.client.post(url, headers=self.tutor_headers).status_code, 404)
