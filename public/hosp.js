// Hospital data: hidden patient cases, lab panels, imaging, and shared helpers.
import { connect } from './common.js';

export const XRAY_PARTS = {
  chest:   { label: 'Chest X-ray (PA)',       kv: 110, mas: 3,  icon: 'chest' },
  abdomen: { label: 'Abdomen X-ray (AP)',     kv: 80,  mas: 20, icon: 'abdomen' },
  forearm: { label: 'Forearm X-ray',          kv: 55,  mas: 4,  icon: 'bone' },
  hand:    { label: 'Hand X-ray',             kv: 50,  mas: 2,  icon: 'bone' },
  leg:     { label: 'Lower leg X-ray',        kv: 60,  mas: 5,  icon: 'bone' },
};

export const US_PARTS = {
  ruq:    { label: 'Ultrasound: liver & gallbladder', icon: 'abdomen', where: 'under the right ribs' },
  rlq:    { label: 'Ultrasound: appendix (right lower belly)', icon: 'abdomen', where: 'lower right belly' },
  heart:  { label: 'Echo: heart ultrasound', icon: 'heart', where: 'left side of the chest' },
  kidney: { label: 'Ultrasound: kidneys', icon: 'kidney', where: 'side of the back, below the ribs' },
  groin:  { label: 'Ultrasound: groin', icon: 'abdomen', where: 'groin crease' },
};
export const CT_PARTS = {
  head:    { label: 'CT head', icon: 'head', n: 24 },
  chest:   { label: 'CT chest', icon: 'chest', n: 28 },
  abdomen: { label: 'CT abdomen & pelvis', icon: 'abdomen', n: 32 },
};

export const LAB_TESTS = [
  { k: 'WBC',  name: 'White blood cells', unit: '×10⁹/L', lo: 4.0, hi: 11.0, dp: 1, tube: 'lavender' },
  { k: 'NEUT', name: 'Neutrophils',       unit: '%',      lo: 40,  hi: 75,   dp: 0, tube: 'lavender' },
  { k: 'HB',   name: 'Hemoglobin',        unit: 'g/dL',   lo: 12.0, hi: 16.5, dp: 1, tube: 'lavender' },
  { k: 'PLT',  name: 'Platelets',         unit: '×10⁹/L', lo: 150, hi: 400,  dp: 0, tube: 'lavender' },
  { k: 'CRP',  name: 'C-reactive protein', unit: 'mg/L',  lo: 0,   hi: 5,    dp: 0, tube: 'gold' },
  { k: 'NA',   name: 'Sodium',            unit: 'mmol/L', lo: 135, hi: 145,  dp: 0, tube: 'gold' },
  { k: 'K',    name: 'Potassium',         unit: 'mmol/L', lo: 3.5, hi: 5.0,  dp: 1, tube: 'gold' },
  { k: 'CREA', name: 'Creatinine',        unit: 'mg/dL',  lo: 0.6, hi: 1.2,  dp: 2, tube: 'gold' },
  { k: 'GLU',  name: 'Glucose',           unit: 'mg/dL',  lo: 70,  hi: 110,  dp: 0, tube: 'gold' },
  { k: 'ALT',  name: 'ALT (liver)',       unit: 'U/L',    lo: 7,   hi: 56,   dp: 0, tube: 'gold' },
  { k: 'ALP',  name: 'Alkaline phosphatase', unit: 'U/L', lo: 44,  hi: 147,  dp: 0, tube: 'gold' },
  { k: 'BILI', name: 'Bilirubin',         unit: 'mg/dL',  lo: 0.3, hi: 1.2,  dp: 1, tube: 'gold' },
  { k: 'LIP',  name: 'Lipase',            unit: 'U/L',    lo: 10,  hi: 60,   dp: 0, tube: 'gold' },
  { k: 'INR',  name: 'INR (clotting)',    unit: '',       lo: 0.8, hi: 1.2,  dp: 1, tube: 'blue' },
];

export const SURGERIES = {
  appendectomy: 'Robotic appendectomy',
  hernia: 'Robotic inguinal hernia repair',
  chole: 'Robotic cholecystectomy',
  meckel: "Robotic Meckel's diverticulectomy",
  ovary: 'Robotic ovarian cystectomy',
  kidney: 'Robotic partial nephrectomy',
  asd: 'Robotic ASD closure (heart)',
  mitral: 'Robotic mitral valve repair (heart)',
};

// Hidden "case" behind each patient. The device pages use it to produce realistic findings.
export const CASES = {
  healthy:     { label: 'Healthy (normal results)', labs: {}, xray: {} },
  appendicitis:{ label: 'Acute appendicitis', complaint: 'Pain in the lower right belly, fever, nausea',
                 labs: { WBC: 15.8, NEUT: 86, CRP: 88 }, xray: { abdomen: 'appendicolith' }, us: { rlq: 'appendicitis' }, ct: { abdomen: 'appendicitis' }, surgery: 'appendectomy',
                 truth: 'Appendicitis: high WBC + CRP; small calcified stone (appendicolith) in the right lower quadrant.' },
  gallstones:  { label: 'Gallstones / cholecystitis', complaint: 'Pain under the right ribs after fatty food',
                 labs: { WBC: 12.9, CRP: 54, ALP: 196, BILI: 2.1, ALT: 88 }, xray: { abdomen: 'gallstones' }, us: { ruq: 'gallstones' }, ct: { abdomen: 'gallstones' }, surgery: 'chole',
                 truth: 'Cholecystitis: raised WBC/CRP, raised ALP and bilirubin; gallstones in the right upper quadrant.' },
  hernia:      { label: 'Inguinal hernia', complaint: 'Lump in the groin that gets bigger when coughing',
                 labs: {}, xray: { abdomen: 'herniagas' }, us: { groin: 'hernia' }, ct: { abdomen: 'hernia' }, surgery: 'hernia',
                 truth: 'Inguinal hernia: bowel gas extending into the groin.' },
  pneumonia:   { label: 'Pneumonia', complaint: 'Cough, fever, short of breath',
                 labs: { WBC: 17.2, NEUT: 88, CRP: 142 }, xray: { chest: 'consolidation' }, ct: { chest: 'consolidation' },
                 truth: 'Right lower lobe pneumonia: white patch (consolidation) at the right lung base.' },
  pneumothorax:{ label: 'Collapsed lung (pneumothorax)', complaint: 'Sudden chest pain and breathlessness',
                 labs: {}, xray: { chest: 'pneumothorax' }, ct: { chest: 'pneumothorax' },
                 truth: 'Left pneumothorax: no lung markings at the left apex, visible lung edge.' },
  forearm:     { label: 'Broken forearm (radius)', complaint: 'Fell on an outstretched hand, wrist painful and swollen',
                 labs: {}, xray: { forearm: 'fracture' }, truth: 'Distal radius fracture.' },
  hand:        { label: 'Broken finger', complaint: 'Finger jammed in a door',
                 labs: {}, xray: { hand: 'fracture' }, truth: 'Fracture of a proximal phalanx.' },
  leg:         { label: 'Broken shin (tibia)', complaint: 'Sports injury, cannot walk on the leg',
                 labs: {}, xray: { leg: 'fracture' }, truth: 'Mid-shaft tibia fracture.' },
  kidneystone: { label: 'Kidney stone', complaint: 'Sudden severe pain in the right side of the back, comes in waves, blood in urine',
                 labs: { WBC: 11.4, CREA: 1.4 }, xray: { abdomen: 'kidneystone' }, us: { kidney: 'stone' }, ct: { abdomen: 'kidneystone' },
                 truth: 'Right kidney stone: bright stone with shadow and a swollen (hydronephrotic) right kidney.' },
  meckel:      { label: "Meckel's diverticulitis", complaint: 'Pain around the belly button moving to the lower belly, vomiting',
                 labs: { WBC: 14.2, NEUT: 82, CRP: 64 }, xray: {}, us: { rlq: 'meckel' }, ct: { abdomen: 'appendicitis' }, surgery: 'meckel',
                 truth: "Inflamed pouch on the small bowel (Meckel's): blind-ending thick-walled loop, appendix itself is normal." },
  ovcyst:      { label: 'Ovarian cyst', complaint: 'Dull ache low on one side of the belly, feels bloated',
                 labs: { WBC: 7.2 }, xray: {}, us: { rlq: 'ovcyst' }, ct: { abdomen: 'ovcyst' }, surgery: 'ovary',
                 truth: 'Large round black (fluid-filled) cyst next to the uterus with a thin wall and bright echoes behind it.' },
  kidneytumor: { label: 'Kidney tumor', complaint: 'Blood in the urine, no pain, found on a check-up',
                 labs: { HGB: 11.8, CREA: 1.1 }, xray: {}, us: { kidney: 'tumor' }, ct: { abdomen: 'kidneytumor' }, surgery: 'kidney',
                 truth: 'Solid round lump bulging from the kidney (not black like a cyst), lights up with contrast on CT.' },
  concussion:  { label: 'Head injury (small bleed)', complaint: 'Hit head falling off a bike, headache, vomited twice',
                 labs: {}, xray: {}, ct: { head: 'bleed' },
                 truth: 'Small epidural bleed: bright lens-shaped blob inside the skull on CT.' },
  asd:         { label: 'Hole in the heart (ASD)', complaint: 'Gets out of breath easily, heart murmur heard at school check-up',
                 labs: {}, xray: {}, us: { heart: 'asd' }, surgery: 'asd',
                 truth: 'Atrial septal defect: gap in the wall between the two upper chambers on echo.' },
  mitral:      { label: 'Leaky mitral valve', complaint: 'Breathless climbing stairs, tired, heart flutters',
                 labs: {}, xray: {}, us: { heart: 'mitral' }, surgery: 'mitral',
                 truth: 'Mitral valve prolapse: back leaflet bulges into the left atrium, which is enlarged.' },
  anemia:      { label: 'Anemia', complaint: 'Tired all the time, pale, dizzy',
                 labs: { HB: 8.1 }, xray: {}, truth: 'Iron-deficiency anemia: low hemoglobin.' },
  diabetes:    { label: 'High blood sugar (diabetes)', complaint: 'Very thirsty, peeing a lot, tired',
                 labs: { GLU: 286 }, xray: {}, truth: 'Diabetes: very high glucose.' },
};
export const randomCase = () => { const k = Object.keys(CASES).filter(k => k !== 'healthy'); return k[Math.floor(Math.random() * k.length)]; };

export function makeLabs(caseId, tests = LAB_TESTS.map(t => t.k)) {
  const c = CASES[caseId] || CASES.healthy, out = {};
  for (const t of LAB_TESTS) {
    if (!tests.includes(t.k)) continue;
    let v = c.labs[t.k];
    if (v == null) v = t.lo + (t.hi - t.lo) * (0.25 + Math.random() * 0.5);
    else v = v * (0.95 + Math.random() * 0.1);
    out[t.k] = +v.toFixed(t.dp);
  }
  return out;
}
export const flag = (t, v) => (v < t.lo ? 'L' : v > t.hi ? 'H' : '');

export function connectHosp(role, onHosp, onOther, onStatus) {
  return connect(role, m => { if (m.t === 'hosp') onHosp(m.hosp); else onOther && onOther(m); }, onStatus);
}
export const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
