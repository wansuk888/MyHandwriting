# Prompt 10 — TTF/OTF Font Export Technical Spike

ทำเป็น research/prototype แยก ห้ามผูกปุ่ม Export TTF/OTF ให้ผู้ใช้ใช้งานจริงจนกว่าจะผ่านเกณฑ์

ศึกษาและทดลอง:
- แปลง centerline strokes เป็น closed outline contours ที่ใช้ใน font glyph ได้
- สร้าง glyph metrics, advance width, side bearings และ Unicode cmap
- จัดการ mark anchors และ GPOS สำหรับสระ/วรรณยุกต์ไทย
- สร้าง GSUB alternate/contextual substitution (เช่น stylistic/contextual alternates) เท่าที่รองรับ
- ตรวจความสามารถของ FontTools/FontForge และวิธีรันแบบ local/private
- ประเมิน license, runtime size, build time และ compatibility
- สร้าง sample TTF/OTF จาก glyph ชุดเล็กและทดสอบใน browser/font viewer/office suite อย่างน้อย 2 โปรแกรม

ต้องรายงาน:
- what works / what does not
- output sample and validation results
- Thai shaping limitations
- OpenType feature support by application
- privacy implications
- recommended implementation architecture
- estimate of remaining engineering work (เป็น effort category ไม่ต้องเดาเวลา)

ข้อห้าม:
- ห้ามนำ raster PNG มาใส่เป็น glyph โดยอ้างว่าเป็น vector font
- ห้ามบอกว่า random alternates ใช้งานได้ทุกโปรแกรมโดยไม่ทดสอบ
- ห้ามส่ง Dataset ขึ้น server โดยไม่จำเป็นและไม่ได้รับอนุญาต
- หากยังไม่ผ่าน ให้คง Font Manager เป็น Experimental/Disabled
