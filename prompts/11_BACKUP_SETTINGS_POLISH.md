# Prompt 11 — Backup, Import/Export Dataset และ Settings

ทำระบบสำรอง/กู้คืน Dataset และ Settings ตาม Data Model

งาน:
- Export ZIP backup พร้อม manifest, schema version และ checksum
- Import wizard: inspect -> validate -> preview counts/conflicts -> confirm -> transactional import
- import policy: skip existing, duplicate as new, replace with explicit warning
- ตรวจ malformed JSON, missing payload, checksum mismatch และ oversized files
- Settings: theme, language, storage info, Cloud sync status, privacy actions
- แยก Delete Local Data และ Delete Cloud Data
- แจ้งเตือน storage usage/quota เท่าที่ browser รองรับ

ข้อกำหนด:
- import ล้มเหลวต้องไม่ทำให้ข้อมูลเดิมเสีย
- ห้าม overwrite IDs แบบเงียบ ๆ
- backup ต้องเปิดอ่าน manifest ได้โดยไม่ต้อง import
- อย่าใส่ secrets/session tokens ใน backup

เพิ่ม tests สำหรับ valid backup, invalid backup, duplicate IDs, partial payload, checksum mismatch และ rollback
