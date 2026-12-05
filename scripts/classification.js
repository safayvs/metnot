// Who uses each Turkish aerodrome. The AWC "owner" flag is unreliable (it called Konya, Diyarbakır, Muş,
// Samandıra… wrong), so this table decides. Sources: Wikipedia "List of airports in Turkey" and
// "List of Turkish Air Force bases and airfields", OurAirports, DHMİ AIP AD 1.3 (the military section lists exactly the MIL ids).
//   mil    = military only            joint  = civil airport that shares the field with a military base
//   closed = no longer in service (kept so a search by code still finds it)
// Everything not listed is civil.
export const MIL = 'LTAB LTAD LTAE LTAG LTAH LTAO LTAV LTBG LTBI LTBK LTBL LTBN LTBP LTBT LTBV LTBX'.split(' ');
export const JOINT = 'LTAN LTAP LTAT LTAU LTBF LTBQ LTCC LTCJ'.split(' ');
export const CLOSED = 'LTAF LTAQ LTBE LTBM LTCH'.split(' ');

export function classify(s) {
  const { mil, joint, closed, ...rest } = s;
  return { ...rest, ...(MIL.includes(s.id) ? { mil: true } : {}), ...(JOINT.includes(s.id) ? { joint: true } : {}), ...(CLOSED.includes(s.id) ? { closed: true } : {}) };
}
