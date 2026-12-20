# Prompt 09 — Optional Supabase Cloud Backup and Sync

เพิ่ม Cloud Sync แบบ opt-in โดยไม่เปลี่ยนให้ Cloud เป็น dependency ของ Local features

ก่อนเริ่ม:
- ตรวจ Supabase project/schema เดิม ถ้ามี
- อ่าน env naming ที่ใช้จริง
- ห้ามแสดงหรือขอ service-role key ใน client

งาน:
1. Supabase Auth optional connection flow
2. SQL migrations สำหรับ metadata tables ตาม Data Model
3. RLS policies บังคับ owner isolation ทุกตาราง
4. private Storage bucket และ object path แบบ owner/project/sample/revision
5. SyncOutbox และ sync engine พร้อม retry/backoff/jitter
6. idempotency operation IDs และ stable entity IDs
7. conflict detection ด้วย revisions; เก็บทั้ง local/remote version และแสดง UI ให้เลือก
8. tombstone สำหรับ delete propagation
9. UI แสดง Pending/Synced/Failed/Conflict และ Last synced
10. explicit enable/disable sync และการ disconnect

Privacy/Security:
- ผู้ใช้ต้องกดเปิด Sync เองและเห็นคำอธิบายข้อมูลที่จะถูกอัปโหลด
- ห้าม sync raw payload ถ้าผู้ใช้ไม่ได้เปิด sync
- ห้ามใช้ public bucket
- ห้ามใช้ service-role key ใน browser bundle
- ตรวจ RLS/Storage policies ด้วย automated tests หรือ SQL checks
- ลบ Cloud data แยกจาก Local data พร้อม confirmation

ทดสอบ offline edits -> reconnect, duplicate retries, conflict, permission denied, partial upload failure และ cross-device restore
