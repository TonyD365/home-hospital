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
  { k: 'TROP', name: 'Troponin (heart)',  unit: 'ng/L',   lo: 0,   hi: 14,   dp: 0, tube: 'gold' },
];

// Bedside devices: ordered by the doctor, run on a tablet or the computer.
export const DEVICES = {
  ecg:   { label: '12-lead ECG', icon: 'ecg', group: 'Cardiology' },
  mon:   { label: 'Monitor / defibrillator', icon: 'zap', group: 'Cardiology' },
  steth: { label: 'Auscultation (stethoscope)', icon: 'steth', group: 'Bedside' },
  gluc:  { label: 'Finger-stick glucose', icon: 'blood', group: 'Bedside' },
  vent:  { label: 'Ventilator / anesthesia machine', icon: 'lung', group: 'Critical care' },
  pump:  { label: 'IV infusion (pump)', icon: 'drip', group: 'Medications' },
  egd:   { label: 'Gastroscopy (EGD)', icon: 'scope', group: 'Endoscopy' },
  colon: { label: 'Colonoscopy', icon: 'scope', group: 'Endoscopy' },
  eye:   { label: 'Fundoscopy (ophthalmoscope)', icon: 'eye', group: 'Bedside' },
  ear:   { label: 'Otoscopy (ear)', icon: 'ear', group: 'Bedside' },
  mri_head:    { label: 'MRI brain', icon: 'mri', group: 'MRI', mri: 'head' },
  mri_abdomen: { label: 'MRI abdomen', icon: 'mri', group: 'MRI', mri: 'abdomen' },
};
export const INFUSIONS = {
  saline: { label: 'Normal saline 0.9% 1000 mL', vol: 1000, rate: 125, note: 'over 8 h' },
  abx:    { label: 'Ceftriaxone 2 g in 100 mL', vol: 100, rate: 200, note: 'over 30 min' },
  insulin:{ label: 'Insulin 50 units in 50 mL', vol: 50, rate: 5, note: '5 units/h' },
  blood:  { label: 'Packed red cells 1 unit (300 mL)', vol: 300, rate: 150, note: 'over 2 h' },
};
// Physiology the devices read. Missing fields fall back to NORMAL.
export const NORMAL = { hr: 76, bp: [122, 78], spo2: 98, rr: 14, temp: 36.8, rhythm: 'nsr', heart: 'normal', lung: {}, eye: 'normal', ear: 'normal', scope: {}, comp: 1 };
export const physio = c => ({ ...NORMAL, ...((CASES[c] || {}).phys || {}) });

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
  appendicitis:{ phys: { hr: 104, temp: 38.4, rhythm: 'tachy' },  label: 'Acute appendicitis', complaint: 'Pain in the lower right belly, fever, nausea',
                 labs: { WBC: 15.8, NEUT: 86, CRP: 88 }, xray: { abdomen: 'appendicolith' }, us: { rlq: 'appendicitis' }, ct: { abdomen: 'appendicitis' }, surgery: 'appendectomy',
                 truth: 'Appendicitis: high WBC + CRP; small calcified stone (appendicolith) in the right lower quadrant.' },
  gallstones:  { phys: { hr: 92, temp: 38.0 },  label: 'Gallstones / cholecystitis', complaint: 'Pain under the right ribs after fatty food',
                 labs: { WBC: 12.9, CRP: 54, ALP: 196, BILI: 2.1, ALT: 88 }, xray: { abdomen: 'gallstones' }, us: { ruq: 'gallstones' }, ct: { abdomen: 'gallstones' }, surgery: 'chole',
                 truth: 'Cholecystitis: raised WBC/CRP, raised ALP and bilirubin; gallstones in the right upper quadrant.' },
  hernia:      { label: 'Inguinal hernia', complaint: 'Lump in the groin that gets bigger when coughing',
                 labs: {}, xray: { abdomen: 'herniagas' }, us: { groin: 'hernia' }, ct: { abdomen: 'hernia' }, surgery: 'hernia',
                 truth: 'Inguinal hernia: bowel gas extending into the groin.' },
  pneumonia:   { phys: { hr: 112, rr: 26, spo2: 89, temp: 39.1, rhythm: 'tachy', lung: { rb: 'crackles', rm: 'crackles' }, comp: 0.6 },  label: 'Pneumonia', complaint: 'Cough, fever, short of breath',
                 labs: { WBC: 17.2, NEUT: 88, CRP: 142 }, xray: { chest: 'consolidation' }, ct: { chest: 'consolidation' },
                 truth: 'Right lower lobe pneumonia: white patch (consolidation) at the right lung base.' },
  pneumothorax:{ phys: { hr: 118, rr: 30, spo2: 88, rhythm: 'tachy', lung: { la: 'absent', lm: 'absent', lb: 'absent' }, comp: 0.35, ptx: 1 },  label: 'Collapsed lung (pneumothorax)', complaint: 'Sudden chest pain and breathlessness',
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
  concussion:  { phys: { hr: 58, bp: [168, 92], eye: 'papilledema' },  label: 'Head injury (small bleed)', complaint: 'Hit head falling off a bike, headache, vomited twice',
                 labs: {}, xray: {}, ct: { head: 'bleed' },
                 truth: 'Small epidural bleed: bright lens-shaped blob inside the skull on CT.' },
  asd:         { phys: { rhythm: 'rbbb', heart: 'asd' },  label: 'Hole in the heart (ASD)', complaint: 'Gets out of breath easily, heart murmur heard at school check-up',
                 labs: {}, xray: {}, us: { heart: 'asd' }, surgery: 'asd',
                 truth: 'Atrial septal defect: gap in the wall between the two upper chambers on echo.' },
  mitral:      { phys: { hr: 96, rhythm: 'af', heart: 'mr' },  label: 'Leaky mitral valve', complaint: 'Breathless climbing stairs, tired, heart flutters',
                 labs: {}, xray: {}, us: { heart: 'mitral' }, surgery: 'mitral',
                 truth: 'Mitral valve prolapse: back leaflet bulges into the left atrium, which is enlarged.' },
  anemia:      { phys: { hr: 104, rhythm: 'tachy', heart: 'flow' },  label: 'Anemia', complaint: 'Tired all the time, pale, dizzy',
                 labs: { HB: 8.1 }, xray: {}, truth: 'Iron-deficiency anemia: low hemoglobin.' },
  diabetes:    { label: 'High blood sugar (diabetes)', complaint: 'Very thirsty, peeing a lot, tired',
                 labs: { GLU: 286 }, xray: {}, truth: 'Diabetes: very high glucose.' },
};
Object.assign(CASES, {
  mi:      { label: 'Heart attack (STEMI)', complaint: 'Crushing chest pain going to the left arm, sweaty, for 40 minutes',
             phys: { hr: 98, bp: [100, 64], spo2: 94, rhythm: 'stemi', heart: 'normal', lung: { rb: 'crackles', lb: 'crackles' } },
             labs: { TROP: 1840, WBC: 11.8 }, xray: {}, truth: 'Anterior STEMI: ST elevation in V1–V4, very high troponin. Needs the cath lab now.' },
  arrest:  { label: 'Cardiac arrest (VF)', complaint: 'Collapsed in the waiting room, not breathing',
             phys: { hr: 0, bp: [0, 0], spo2: 0, rr: 0, rhythm: 'vf', arrest: 1 }, labs: { K: 6.4 }, xray: {},
             truth: 'Ventricular fibrillation: start CPR, shock 200 J, adrenaline after the 3rd shock. High potassium.' },
  asthma:  { label: 'Asthma attack', complaint: 'Wheezing and can hardly speak, inhaler not helping',
             phys: { hr: 124, rr: 32, spo2: 90, rhythm: 'tachy', lung: { ra: 'wheeze', la: 'wheeze', rm: 'wheeze', lm: 'wheeze', rb: 'wheeze', lb: 'wheeze' }, comp: 0.8, raw: 3 },
             labs: {}, xray: {}, truth: 'Severe asthma: wheeze everywhere, high airway pressures on the ventilator.' },
  ulcer:   { label: 'Bleeding stomach ulcer', complaint: 'Vomited dark "coffee grounds", black stools, dizzy',
             phys: { hr: 116, bp: [96, 58], rhythm: 'tachy' }, labs: { HB: 7.9 }, scope: { egd: 'ulcer' }, xray: {},
             truth: 'Bleeding ulcer in the stomach: crater with a visible vessel. Low hemoglobin — transfuse.' },
  polyp:   { label: 'Colon polyp', complaint: 'Blood on the toilet paper, family history of bowel cancer',
             labs: { HB: 11.6 }, scope: { colon: 'polyp' }, xray: {}, truth: 'Polyp in the transverse colon — remove and send for biopsy.' },
  otitis:  { label: 'Ear infection (otitis media)', complaint: 'Ear pain and fever since yesterday',
             phys: { temp: 38.6, hr: 100 }, ear: 'otitis', labs: { WBC: 12.1 }, xray: {}, truth: 'Red, bulging ear drum: acute otitis media.' },
  pacemaker: { label: 'Complete heart block', complaint: 'Fainted twice today, very slow pulse',
             phys: { hr: 34, bp: [92, 50], rhythm: 'chb' }, labs: {}, xray: {}, truth: 'Complete heart block: P waves and QRS march separately. Needs pacing.' },
});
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
