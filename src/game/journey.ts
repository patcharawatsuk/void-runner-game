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
  { name: 'EXOPLANETS', subtitle: 'ดาวเคราะห์นอกระบบ · โลกของดาวดวงอื่น', detail: 'ดาวเคราะห์โคจรรอบดาวฤกษ์อื่น การผ่านหน้าดาวทำให้แสงหรี่ลงและช่วยให้เราค้นพบมัน · ระบบสมมติ ไม่ได้ยืนยันว่ามีสิ่งมีชีวิต', startLy: 40 },
  { name: 'STELLAR NURSERY', subtitle: 'แหล่งกำเนิดดาว · เมฆโมเลกุล', detail: 'แก๊สเย็นหนาแน่นยุบตัวด้วยแรงโน้มถ่วงและก่อดาวใหม่ · สีเนบิวลาเชิงศิลป์', startLy: 400 },
  { name: 'PROTOSTAR', subtitle: 'ดาวก่อนเกิด · มวลสารกำลังรวมตัว', detail: 'ดาวอ่อนสะสมมวลผ่านจานและอาจพ่นลำสสาร ยังไม่ฟิวชันไฮโดรเจนอย่างเสถียร · ภาพจำลอง', startLy: 1300 },
  { name: 'MAIN-SEQUENCE BINARY', subtitle: 'ดาวคู่ · ช่วงฟิวชันไฮโดรเจน', detail: 'ดาวฤกษ์สองดวงโคจรรอบศูนย์มวลร่วม ดาวลำดับหลักหลอมไฮโดรเจนในแกน · ภาพจำลอง', startLy: 2500 },
  { name: 'RED GIANT', subtitle: 'ดาวยักษ์แดง · ชั้นนอกที่ขยายตัว', detail: 'ดาวมวลใกล้ดวงอาทิตย์พองตัวเมื่อไฮโดรเจนในแกนลดลง ผิวเย็นจึงแดงขึ้น · ภาพจำลอง', startLy: 4000 },
  { name: 'PLANETARY NEBULA', subtitle: 'เนบิวลาดาวเคราะห์ · เปลือกแก๊สเรืองแสง', detail: 'เปลือกแก๊สจากดาวมวลต่ำถึงปานกลาง ไม่เกี่ยวกับการสร้างดาวเคราะห์ · สีเชิงศิลป์', startLy: 6000 },
  { name: 'WHITE DWARF', subtitle: 'ดาวแคระขาว · แกนดาวที่ค่อย ๆ เย็นลง', detail: 'ซากดาวขนาดใกล้โลก ไม่มีฟิวชันต่อเนื่อง เป็นอนาคตของดวงอาทิตย์ · ขนาดขยายในภาพ', startLy: 8000 },
  { name: 'SUPERNOVA REMNANT', subtitle: 'ซากซูเปอร์โนวา · แนวคลื่นกระแทก', detail: 'เศษดาวและแก๊สที่ถูกคลื่นกระแทกหลังซูเปอร์โนวา กระจายธาตุสู่ห้วงอวกาศ · สีเชิงศิลป์', startLy: 11000 },
  { name: 'NEUTRON STAR', subtitle: 'ดาวนิวตรอน · ซากดาวหนาแน่นยิ่งยวด', detail: 'ซากดาวมวลมากบางดวงเป็นดาวนิวตรอน พัลซาร์ตรวจได้เมื่อลำรังสีกวาดผ่านเรา · ลำแสงจำลอง', startLy: 16000 },
  { name: 'EVENT HORIZON', subtitle: 'หลุมดำ · จานพอกพูนมวล', detail: 'แสงมาจากสสารร้อนรอบหลุมดำ ไม่ใช่ภายในขอบฟ้าเหตุการณ์ · ไม่ได้จำลองเลนส์โน้มถ่วงจริง', startLy: 26000 },
  { name: 'GLOBULAR CLUSTER', subtitle: 'กระจุกดาวทรงกลม · ดาวเก่าแก่รวมตัวกัน', detail: 'ดาวหลายหมื่นถึงหลายล้านดวงยึดกันด้วยแรงโน้มถ่วง หลายกระจุกอยู่ในฮาโลของกาแล็กซีและมีอายุมาก · ภาพจำลอง', startLy: 50000 },
  { name: 'MILKY WAY', subtitle: 'ทางช้างเผือก · บ้านของระบบสุริยะ', detail: 'กาแล็กซีของเราเป็นกังหันมีคาน ระบบสุริยะอยู่ในจานกาแล็กซี · มุมมองภายนอกสมมติ', startLy: 100000 },
  { name: 'ANDROMEDA', subtitle: 'แอนโดรเมดา · กาแล็กซีเพื่อนบ้าน', detail: 'กาแล็กซีกังหันห่างโลกประมาณ 2.5 ล้านปีแสง มีดาราจักรบริวาร · ภาพจำลอง', startLy: 2537000 },
  { name: 'GALAXY CLUSTER', subtitle: 'กระจุกกาแล็กซี · ระบบที่แรงโน้มถ่วงยึดไว้', detail: 'ประกอบด้วยกาแล็กซี แก๊สร้อน และสสารมืด · ภาพแสดงดาว ไม่ใช่ภาพสสารมืด', startLy: 60000000 },
  { name: 'QUASAR', subtitle: 'เควซาร์ · ใจกลางกาแล็กซีสว่างยิ่งยวด', detail: 'สสารที่ตกสู่หลุมดำมวลยิ่งยวดปล่อยพลังงานมหาศาล เควซาร์บางแห่งมีลำสสารพุ่งออกสองขั้ว · ภาพเชิงศิลป์ ไม่ใช่แสงจากในหลุมดำ', startLy: 2400000000 },
  { name: 'DEEP FIELD', subtitle: 'ห้วงลึกจักรวาล · แสงจากอดีต', detail: 'แสงกาแล็กซีไกลใช้เวลาเดินทางนาน เราจึงเห็นอดีตของมัน · ทุ่งกาแล็กซีสมมติ', startLy: 8000000000 },
  { name: 'COSMIC WEB', subtitle: 'ใยจักรวาล · โครงข่ายกาแล็กซีและช่องว่าง', detail: 'กาแล็กซีและสสารรวมตามเส้นใยล้อมช่องว่างขนาดใหญ่ สสารมืดช่วยสร้างโครงข่ายด้วยแรงโน้มถ่วง · แผนภาพแนวคิด ไม่ใช่ภาพถ่ายสสารมืด', startLy: 12000000000 },
] as const;

export type JourneyZone = typeof JOURNEY_ZONES[number];

const ENGLISH_FACTS: Record<JourneyZone['name'], { subtitle: string; detail: string }> = {
  'SOL SYSTEM': { subtitle: 'Solar System · Earth and the Sun', detail: 'Earth has liquid surface water. The Sun generates energy through nuclear fusion · Illustrative view' },
  'MOON': { subtitle: 'Moon · Traces on a rocky surface', detail: 'Impact craters persist because the Moon has almost no atmosphere and little erosion · Procedural surface' },
  'MARS': { subtitle: 'Mars · A rust-colored world', detail: 'Iron oxides give Mars its red surface. Its two moons are Phobos and Deimos · Illustrative view' },
  'ASTEROID BELT': { subtitle: 'Asteroid belt · Rocky remnants', detail: 'Located between Mars and Jupiter. Real asteroids are much farther apart than in this illustration' },
  'JUPITER': { subtitle: 'Jupiter · Gas giant', detail: 'The largest planet in the Solar System. Its cloud bands and Great Red Spot are atmospheric wind and storm systems · Illustrative view' },
  'SATURN': { subtitle: 'Saturn · Rings of ice', detail: 'The rings contain countless pieces of ice and rock, not a solid sheet · Illustrative view' },
  'URANUS': { subtitle: 'Uranus · An ice giant on its side', detail: 'Its rotation axis tilts about 98 degrees. Uranus has faint rings, and methane contributes to its blue-green color · Illustrative view' },
  'NEPTUNE': { subtitle: 'Neptune · Winds on an ice giant', detail: 'An ice giant with very strong winds. Its true color is paler than familiar deep-blue images suggest · Illustrative view' },
  'KUIPER FRONTIER': { subtitle: 'Kuiper belt · Pluto and icy worlds', detail: 'A belt of icy objects beyond Neptune. Pluto is a dwarf planet in this region · Illustrative view' },
  'OORT CLOUD': { subtitle: 'Oort cloud · A distant comet shell', detail: 'A proposed, nearly spherical reservoir of comets around the Solar System, not yet directly observed · Conceptual view' },
  'INTERSTELLAR MEDIUM': { subtitle: 'Interstellar medium · Thin gas and dust', detail: 'The space between stars contains very dilute gas and dust · Color and density are enhanced here' },
  'EXOPLANETS': { subtitle: 'Exoplanets · Worlds of other stars', detail: 'Planets orbit other stars. A transit dims the star and can help reveal a planet · Imagined system, not evidence of life' },
  'STELLAR NURSERY': { subtitle: 'Stellar nursery · Molecular clouds', detail: 'Dense, cold gas collapses under gravity to form new stars · Artistic nebula colors' },
  'PROTOSTAR': { subtitle: 'Protostar · Gathering matter', detail: 'A young star gains mass through a disk and may launch jets. It has not yet reached stable hydrogen fusion · Illustrative view' },
  'MAIN-SEQUENCE BINARY': { subtitle: 'Binary stars · Hydrogen fusion', detail: 'Two stars orbit their shared center of mass. Main-sequence stars fuse hydrogen in their cores · Illustrative view' },
  'RED GIANT': { subtitle: 'Red giant · Expanding outer layers', detail: 'A Sun-like star expands as core hydrogen runs low. Its cooler surface becomes redder · Illustrative view' },
  'PLANETARY NEBULA': { subtitle: 'Planetary nebula · Glowing gas shells', detail: 'Gas shed by a low- to intermediate-mass star, unrelated to planet formation · Artistic colors' },
  'WHITE DWARF': { subtitle: 'White dwarf · A cooling stellar core', detail: 'An Earth-sized stellar remnant without sustained fusion, the future of the Sun · Enlarged for visibility' },
  'SUPERNOVA REMNANT': { subtitle: 'Supernova remnant · Shock fronts', detail: 'Stellar debris and shock-heated gas after a supernova spread elements through space · Artistic colors' },
  'NEUTRON STAR': { subtitle: 'Neutron star · An extremely dense remnant', detail: 'Some massive stars leave neutron stars. A pulsar is detected when its radiation beam sweeps across us · Illustrative beams' },
  'EVENT HORIZON': { subtitle: 'Black hole · Accretion disk', detail: 'Light comes from hot matter around the black hole, not from inside its event horizon · Not a physical gravitational-lensing simulation' },
  'GLOBULAR CLUSTER': { subtitle: 'Globular cluster · Ancient stars together', detail: 'Tens of thousands to millions of stars are bound by gravity. Many clusters are ancient and inhabit galactic halos · Illustrative view' },
  'MILKY WAY': { subtitle: 'Milky Way · Home of the Solar System', detail: 'Our galaxy is a barred spiral. The Solar System lies in its disk · Imagined external view' },
  'ANDROMEDA': { subtitle: 'Andromeda · A neighboring galaxy', detail: 'A spiral galaxy about 2.5 million light-years from Earth, with satellite galaxies · Illustrative view' },
  'GALAXY CLUSTER': { subtitle: 'Galaxy cluster · Bound by gravity', detail: 'Contains galaxies, hot gas, and dark matter · This view depicts stars, not an image of dark matter' },
  'QUASAR': { subtitle: 'Quasar · A brilliant galactic nucleus', detail: 'Matter accreting onto a supermassive black hole releases enormous energy. Some quasars launch bipolar jets · Artistic view, not light from inside the black hole' },
  'DEEP FIELD': { subtitle: 'Deep field · Light from the past', detail: 'Light from distant galaxies takes a long time to reach us, so we see their past · An imagined galaxy field' },
  'COSMIC WEB': { subtitle: 'Cosmic web · Filaments and voids', detail: 'Galaxies and matter gather along filaments surrounding vast voids. Dark matter helps shape this network through gravity · Conceptual map, not a photograph of dark matter' },
};

/** Localized atlas copy; the original Thai fields and stable English identifiers remain intact. */
export function localizedJourneyZone(zone: JourneyZone, language: 'th' | 'en'): { name: string; subtitle: string; detail: string } {
  if (language === 'en') return { name: zone.name, ...ENGLISH_FACTS[zone.name] };
  return { name: zone.subtitle.split('·')[0]!.trim(), subtitle: zone.subtitle, detail: zone.detail };
}

export function localizedRouteNote(language: 'th' | 'en'): string {
  return language === 'th' ? JOURNEY_ROUTE_NOTE : 'Cinematic route · Fictional cumulative distance, not actual spatial order · Not to scale';
}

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
