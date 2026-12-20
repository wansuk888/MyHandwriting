# Prompt 07 — Randomized Handwriting Renderer

สร้าง rendering engine แยกจาก UI ตามผล Technical Spike ที่อนุมัติแล้ว

เป้าหมาย:
- รับ shaped glyph runs และ mapping กลับไปยัง source cluster
- เลือก active sample จาก Glyph Library
- รักษา HarfBuzz advances/offsets และ mark positioning
- ใช้ sample metrics/anchors สำหรับ baseline และ mark adjustment
- seeded PRNG เพื่อ reproducibility
- render manifest เก็บ seed, dataset revision, config และ selected sample IDs
- โหมด Natural, Realistic, Clean, Random, Consistent
- bounded geometric variation: scale, rotation, baseline/spacing jitter
- adjacent duplicate avoidance เมื่อมี candidate มากพอ
- missing glyph fallback ที่มองเห็นได้และรายงาน coverage

กฎ:
- renderer ห้ามแก้ raw source samples
- ห้ามสุ่ม transform จนสระ/วรรณยุกต์ผิดตำแหน่ง
- same seed + same dataset revision + same config ต้องได้ manifest/output เดิม
- หากมี sample เดียวให้ render ได้ ไม่ throw
- ใช้ sample จริงเท่านั้น; ห้ามวาด glyph ปลอมแทนผู้ใช้โดยไม่แจ้ง

เพิ่ม unit tests สำหรับ deterministic seed, weighting, inactive samples, no-sample case, Thai marks และ adjacent variants
