export const ZONE_SECONDS = 24;
export const JOURNEY_ROUTE_NOTE = 'เส้นทางภาพยนตร์ · ระยะสะสมเชิงสมมติ ไม่ใช่ลำดับตำแหน่งจริง · ภาพไม่ตามมาตราส่วน';

// startLy is a cinematic route coordinate, not the object's distance from Earth.
// The stellar stops illustrate different evolutionary branches, not one star's entire life.
export const JOURNEY_ZONES = [
  { name: 'SOL SYSTEM', subtitle: 'ระบบสุริยะ · โลกและดวงอาทิตย์', detail: 'โลกมีน้ำของเหลวบนพื้นผิว ดวงอาทิตย์สร้างพลังงานด้วยฟิวชัน · ภาพจำลอง', startLy: 0 },
  { name: 'MOON', subtitle: 'ดวงจันทร์ · ร่องรอยบนผิวหิน', detail: 'หลุมอุกกาบาตคงอยู่ได้นาน เพราะแทบไม่มีบรรยากาศและการกัดเซาะ · ลวดลายจำลอง', startLy: 0.00002 },
  { name: 'MARS', subtitle: 'ดาวอังคาร · โลกสีสนิม', detail: 'เหล็กออกไซด์ทำให้ผิวดาวเป็นสีแดง มีดวงจันทร์โฟบอสและดีมอส · ภาพจำลอง', startLy: 0.00004 },
  { name: 'ASTEROID BELT', subtitle: 'แถบดาวเคราะห์น้อย · เศษหินระหว่างดาว', detail: 'อยู่ระหว่างดาวอังคารกับดาวพฤหัสบดี ของจริงห่างกันมากกว่าภาพจำลองนี้', startLy: 0.00007 },
  { name: 'JUPITER', subtitle: 'ดาวพฤหัสบดี · ยักษ์แก๊ส', detail: 'ดาวเคราะห์ใหญ่ที่สุดในระบบสุริยะ แถบเมฆและจุดแดงใหญ่คือระบบลมพายุ · ภาพจำลอง', startLy: 0.00012 },
  { name: 'SATURN', subtitle: 'ดาวเสาร์ · วงแหวนแห่งน้ำแข็ง', detail: 'วงแหวนประกอบด้วยชิ้นน้ำแข็งและหินนับมากมาย ไม่ใช่แผ่นตัน · ภาพจำลอง', startLy: 0.0002 },
  { name: 'URANUS', subtitle: 'ดาวยูเรนัส · ยักษ์น้ำแข็งที่เอียงข้าง', detail: 'แกนหมุนเอียงราว 98 องศา มีวงแหวนจาง ๆ และมีเทนช่วยให้สีฟ้าเขียว · ภาพจำลอง', startLy: 0.00035 },
  { name: 'NEPTUNE', subtitle: 'ดาวเนปจูน · ลมเหนือโลกน้ำแข็ง', detail: 'ยักษ์น้ำแข็งที่มีลมแรงมาก สีจริงอ่อนกว่าภาพสีน้ำเงินเข้มที่คุ้นตา · ภาพจำลอง', startLy: 0.00055 },
  { name: 'KUIPER FRONTIER', subtitle: 'แถบไคเปอร์ · พลูโตและโลกน้ำแข็ง', detail: 'แถบวัตถุน้ำแข็งเลยเนปจูน พลูโตเป็นดาวเคราะห์แคระในบริเวณนี้ · ภาพจำลอง', startLy: 0.0013 },
  { name: 'OORT CLOUD', subtitle: 'เมฆออร์ต · เปลือกดาวหางไกลโพ้น', detail: 'แหล่งดาวหางทรงเกือบกลมที่คาดว่าล้อมระบบสุริยะ ยังไม่เห็นโดยตรง · ภาพแนวคิด', startLy: 0.8 },
  { name: 'INTERSTELLAR MEDIUM', subtitle: 'สสารระหว่างดาว · แก๊สและฝุ่นเบาบาง', detail: 'ช่องว่างระหว่างดาวมีแก๊สและฝุ่น แต่เจือจางมาก · ภาพนี้เพิ่มสีและความหนาแน่น', startLy: 4.24 },
  { name: 'STELLAR NURSERY', subtitle: 'แหล่งกำเนิดดาว · เมฆโมเลกุล', detail: 'แก๊สเย็นหนาแน่นยุบตัวด้วยแรงโน้มถ่วงและก่อดาวใหม่ · สีเนบิวลาเชิงศิลป์', startLy: 400 },
  { name: 'PROTOSTAR', subtitle: 'ดาวก่อนเกิด · มวลสารกำลังรวมตัว', detail: 'ดาวอ่อนสะสมมวลผ่านจานและอาจพ่นลำสสาร ยังไม่ฟิวชันไฮโดรเจนอย่างเสถียร · ภาพจำลอง', startLy: 1300 },
  { name: 'MAIN-SEQUENCE BINARY', subtitle: 'ดาวคู่ · ช่วงฟิวชันไฮโดรเจน', detail: 'ดาวฤกษ์สองดวงโคจรรอบศูนย์มวลร่วม ดาวลำดับหลักหลอมไฮโดรเจนในแกน · ภาพจำลอง', startLy: 2500 },
  { name: 'RED GIANT', subtitle: 'ดาวยักษ์แดง · ชั้นนอกที่ขยายตัว', detail: 'ดาวมวลใกล้ดวงอาทิตย์พองตัวเมื่อไฮโดรเจนในแกนลดลง ผิวเย็นจึงแดงขึ้น · ภาพจำลอง', startLy: 4000 },
  { name: 'PLANETARY NEBULA', subtitle: 'เนบิวลาดาวเคราะห์ · เปลือกแก๊สเรืองแสง', detail: 'เปลือกแก๊สจากดาวมวลต่ำถึงปานกลาง ไม่เกี่ยวกับการสร้างดาวเคราะห์ · สีเชิงศิลป์', startLy: 6000 },
  { name: 'WHITE DWARF', subtitle: 'ดาวแคระขาว · แกนดาวที่ค่อย ๆ เย็นลง', detail: 'ซากดาวขนาดใกล้โลก ไม่มีฟิวชันต่อเนื่อง เป็นอนาคตของดวงอาทิตย์ · ขนาดขยายในภาพ', startLy: 8000 },
  { name: 'SUPERNOVA REMNANT', subtitle: 'ซากซูเปอร์โนวา · แนวคลื่นกระแทก', detail: 'เศษดาวและแก๊สที่ถูกคลื่นกระแทกหลังซูเปอร์โนวา กระจายธาตุสู่ห้วงอวกาศ · สีเชิงศิลป์', startLy: 11000 },
  { name: 'NEUTRON STAR', subtitle: 'ดาวนิวตรอน · ซากดาวหนาแน่นยิ่งยวด', detail: 'ซากดาวมวลมากบางดวงเป็นดาวนิวตรอน พัลซาร์ตรวจได้เมื่อลำรังสีกวาดผ่านเรา · ลำแสงจำลอง', startLy: 16000 },
  { name: 'EVENT HORIZON', subtitle: 'หลุมดำ · จานพอกพูนมวล', detail: 'แสงมาจากสสารร้อนรอบหลุมดำ ไม่ใช่ภายในขอบฟ้าเหตุการณ์ · ไม่ได้จำลองเลนส์โน้มถ่วงจริง', startLy: 26000 },
  { name: 'MILKY WAY', subtitle: 'ทางช้างเผือก · บ้านของระบบสุริยะ', detail: 'กาแล็กซีของเราเป็นกังหันมีคาน ระบบสุริยะอยู่ในจานกาแล็กซี · มุมมองภายนอกสมมติ', startLy: 100000 },
  { name: 'ANDROMEDA', subtitle: 'แอนโดรเมดา · กาแล็กซีเพื่อนบ้าน', detail: 'กาแล็กซีกังหันห่างโลกประมาณ 2.5 ล้านปีแสง มีดาราจักรบริวาร · ภาพจำลอง', startLy: 2537000 },
  { name: 'GALAXY CLUSTER', subtitle: 'กระจุกกาแล็กซี · ระบบที่แรงโน้มถ่วงยึดไว้', detail: 'ประกอบด้วยกาแล็กซี แก๊สร้อน และสสารมืด · ภาพแสดงดาว ไม่ใช่ภาพสสารมืด', startLy: 60000000 },
  { name: 'DEEP FIELD', subtitle: 'ห้วงลึกจักรวาล · แสงจากอดีต', detail: 'แสงกาแล็กซีไกลใช้เวลาเดินทางนาน เราจึงเห็นอดีตของมัน · ทุ่งกาแล็กซีสมมติ', startLy: 8000000000 },
] as const;

const CYCLE_LY = 14000000000;
export const LY_IN_AU = 63241.077;

export function journeyAt(elapsed: number) {
  const time = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const stage = Math.floor(time / ZONE_SECONDS);
  const index = stage % JOURNEY_ZONES.length;
  const cycle = Math.floor(stage / JOURNEY_ZONES.length);
  const zone = JOURNEY_ZONES[index]!;
  const next = JOURNEY_ZONES[index + 1]?.startLy ?? CYCLE_LY;
  const progress = (time % ZONE_SECONDS) / ZONE_SECONDS;
  const speedLy = (next - zone.startLy) / ZONE_SECONDS;
  const localDistance = Math.min(next, zone.startLy + (next - zone.startLy) * progress);
  return { index, zone, progress, speedLy, distanceLy: cycle * CYCLE_LY + localDistance };
}

export function formatLightYears(value: number): string {
  return Math.max(0, value).toLocaleString('en-US', {
    minimumFractionDigits: value < 1 ? 6 : 2,
    maximumFractionDigits: value < 1 ? 6 : 2,
  });
}

export function formatWarpSpeed(lightYearsPerSecond: number): string {
  if (lightYearsPerSecond < 0.001) return lightYearsPerSecond.toFixed(6);
  return lightYearsPerSecond.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
