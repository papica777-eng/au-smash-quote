/**
 * Standard Australian Smash Repair Collision Labour Times Matrix
 * Categorized R&R, Repair, and Paint benchmark hours with vehicle class multipliers.
 */

export type LabourCategory =
  | 'Front End'
  | 'Rear End'
  | 'Side & Doors'
  | 'Glass, Paint & ADAS'
  | 'EV / Hybrid (AS 5732)';

export interface VehicleClassOption {
  id: 'sedan' | 'suv' | 'ute' | 'prestige';
  label: string;
  multiplier: number;
}

export const AU_VEHICLE_CLASSES: VehicleClassOption[] = [
  { id: 'sedan', label: 'Hatch / Sedan (1.00×)', multiplier: 1.0 },
  { id: 'suv', label: 'SUV / 4WD Wagon (1.15×)', multiplier: 1.15 },
  { id: 'ute', label: 'Dual-Cab Ute / Commercial (1.20×)', multiplier: 1.2 },
  { id: 'prestige', label: 'Prestige / Euro / EV (1.30×)', multiplier: 1.3 },
];

export interface AuLabourTimeItem {
  code: string;
  category: LabourCategory;
  description: string;
  rrHours: number;
  repairHours: number;
  paintHours: number;
}

export const AU_LABOUR_TIMES: AuLabourTimeItem[] = [
  // Front End
  { code: 'FR-BUMP', category: 'Front End', description: 'FRONT BUMPER BAR COVER (R&R + PAINT)', rrHours: 1.8, repairHours: 0, paintHours: 2.8 },
  { code: 'FR-BUMP-REP', category: 'Front End', description: 'FRONT BUMPER BAR COVER (MINOR REPAIR)', rrHours: 1.4, repairHours: 1.5, paintHours: 2.6 },
  { code: 'FR-REO', category: 'Front End', description: 'FRONT BUMPER REINFORCEMENT IMPACT BEAM', rrHours: 1.0, repairHours: 0, paintHours: 0 },
  { code: 'FR-GRILLE', category: 'Front End', description: 'FRONT RADIATOR GRILLE & BADGE', rrHours: 0.6, repairHours: 0, paintHours: 0 },
  { code: 'FR-HEADL', category: 'Front End', description: 'HEADLAMP ASSEMBLY (R&R + AIM)', rrHours: 0.8, repairHours: 0, paintHours: 0 },
  { code: 'FR-BONNET', category: 'Front End', description: 'BONNET PANEL (REPLACE + PAINT IN/OUT)', rrHours: 1.5, repairHours: 0, paintHours: 3.6 },
  { code: 'FR-GUARD', category: 'Front End', description: 'FRONT GUARD / FENDER (R&R + PAINT)', rrHours: 1.8, repairHours: 0, paintHours: 2.4 },
  { code: 'FR-RADSUP', category: 'Front End', description: 'RADIATOR SUPPORT PANEL & CONDENSER R&I', rrHours: 4.5, repairHours: 0, paintHours: 1.2 },
  { code: 'FR-LINER', category: 'Front End', description: 'FRONT INNER WHEEL ARCH LINER & SPLASH SHIELD', rrHours: 0.5, repairHours: 0, paintHours: 0 },
  { code: 'FR-FOG', category: 'Front End', description: 'FRONT FOG LAMP / DRL BEZEL', rrHours: 0.4, repairHours: 0, paintHours: 0 },
  { code: 'FR-ACTIVE', category: 'Front End', description: 'ACTIVE PEDESTRIAN BONNET HINGE ACTUATOR R&R & RESET', rrHours: 1.2, repairHours: 0, paintHours: 0 },

  // Rear End
  { code: 'RR-TOWBAR', category: 'Rear End', description: 'HEAVY-DUTY TOWBAR, TONGUE & 7/12-PIN HARNESS R&I', rrHours: 1.6, repairHours: 0, paintHours: 0 },
  { code: 'RR-BUMP', category: 'Rear End', description: 'REAR BUMPER BAR COVER (R&R + PAINT)', rrHours: 2.0, repairHours: 0, paintHours: 2.8 },
  { code: 'RR-BUMP-LOW', category: 'Rear End', description: 'REAR BUMPER LOWER VALANCE / DIFFUSER', rrHours: 0.6, repairHours: 0, paintHours: 0 },
  { code: 'RR-SENSORS', category: 'Rear End', description: 'REAR PARKING SENSORS & HARNESS TRANSFER', rrHours: 0.8, repairHours: 0, paintHours: 0.6 },
  { code: 'RR-TAILGATE', category: 'Rear End', description: 'TAILGATE / BOOTLID (RE-SHELL + PAINT IN/OUT)', rrHours: 5.5, repairHours: 0, paintHours: 4.2 },
  { code: 'RR-BEAVER', category: 'Rear End', description: 'BEAVER / REAR BODY PANEL (CUT & REWELD)', rrHours: 7.5, repairHours: 0, paintHours: 2.2 },
  { code: 'RR-FLOOR', category: 'Rear End', description: 'BOOT FLOOR & CHASSIS RAIL PULL / REPAIR', rrHours: 0, repairHours: 6.0, paintHours: 1.2 },
  { code: 'RR-QTR-REP', category: 'Rear End', description: 'REAR QUARTER PANEL (REPAIR + PAINT)', rrHours: 2.2, repairHours: 3.5, paintHours: 3.2 },
  { code: 'RR-QTR-RPL', category: 'Rear End', description: 'REAR QUARTER PANEL (CUT & WELD REPLACE)', rrHours: 11.0, repairHours: 0, paintHours: 3.8 },
  { code: 'RR-TAILLAMP', category: 'Rear End', description: 'TAIL LAMP ASSEMBLY (OUTER OR INNER)', rrHours: 0.4, repairHours: 0, paintHours: 0 },
  { code: 'RR-CAMERA', category: 'Rear End', description: 'REVERSE CAMERA & TAILGATE GARNISH', rrHours: 0.7, repairHours: 0, paintHours: 0 },
  { code: 'RR-MUFFLER', category: 'Rear End', description: 'REAR MUFFLER, TAILPIPE & HEAT SHIELD', rrHours: 1.2, repairHours: 0, paintHours: 0 },

  // Side & Doors
  { code: 'SD-FDOOR-RPL', category: 'Side & Doors', description: 'FRONT DOOR SHELL (RE-SHELL + PAINT IN/OUT)', rrHours: 4.5, repairHours: 0, paintHours: 3.5 },
  { code: 'SD-FDOOR-REP', category: 'Side & Doors', description: 'FRONT DOOR PANEL (REPAIR + PAINT)', rrHours: 1.8, repairHours: 2.5, paintHours: 2.6 },
  { code: 'SD-RDOOR-RPL', category: 'Side & Doors', description: 'REAR DOOR SHELL (RE-SHELL + PAINT IN/OUT)', rrHours: 4.2, repairHours: 0, paintHours: 3.4 },
  { code: 'SD-RDOOR-REP', category: 'Side & Doors', description: 'REAR DOOR PANEL (REPAIR + PAINT)', rrHours: 1.6, repairHours: 2.5, paintHours: 2.5 },
  { code: 'SD-MIRROR', category: 'Side & Doors', description: 'EXTERIOR DOOR MIRROR ASSY (R&R + CAP PAINT)', rrHours: 0.7, repairHours: 0, paintHours: 0.5 },
  { code: 'SD-SILL', category: 'Side & Doors', description: 'SILL / ROCKER PANEL MOULDING & COVER', rrHours: 1.1, repairHours: 0, paintHours: 1.6 },
  { code: 'SD-CANT', category: 'Side & Doors', description: 'CANT RAIL / ROOF TURRET MOULDING & BLEND', rrHours: 0.6, repairHours: 0, paintHours: 1.5 },
  { code: 'SD-ARCH', category: 'Side & Doors', description: 'WHEEL ARCH FLARE / MOULDING & MUDFLAP', rrHours: 0.6, repairHours: 0, paintHours: 0 },

  // Glass, Paint & ADAS
  { code: 'GL-WIND', category: 'Glass, Paint & ADAS', description: 'FRONT WINDSCREEN GLASS (REMOVE & REFIT)', rrHours: 2.0, repairHours: 0, paintHours: 0 },
  { code: 'GL-TGATE', category: 'Glass, Paint & ADAS', description: 'TAILGATE / REAR SCREEN GLASS (R&I)', rrHours: 1.8, repairHours: 0, paintHours: 0 },
  { code: 'PN-BLEND', category: 'Glass, Paint & ADAS', description: 'ADJACENT PANEL COLOUR BLEND & CLEAR COAT', rrHours: 0, repairHours: 0, paintHours: 1.8 },
  { code: 'PN-PEARL', category: 'Glass, Paint & ADAS', description: '3-STAGE PEARL / TRI-COAT COLOUR ALLOWANCE', rrHours: 0, repairHours: 0, paintHours: 1.4 },
  { code: 'PN-BOOTH', category: 'Glass, Paint & ADAS', description: 'SPRAY BOOTH BAKE, MIX & MATCH + DENIB', rrHours: 0, repairHours: 0, paintHours: 2.2 },
  { code: 'AD-SCAN', category: 'Glass, Paint & ADAS', description: 'PRE & POST REPAIR OBD-II DIAGNOSTIC SCAN', rrHours: 0.8, repairHours: 0, paintHours: 0 },
  { code: 'AD-RADAR', category: 'Glass, Paint & ADAS', description: 'FRONT RADAR / AEB / BSM ADAS CALIBRATION', rrHours: 2.0, repairHours: 0, paintHours: 0 },
  { code: 'CH-ALIGN', category: 'Glass, Paint & ADAS', description: '4-WHEEL ALIGNMENT & SUSPENSION MEASURE', rrHours: 1.2, repairHours: 0, paintHours: 0 },
  { code: 'CH-JIG', category: 'Glass, Paint & ADAS', description: 'CHASSIS PULLING SYSTEM SETUP & MEASURE', rrHours: 0, repairHours: 2.5, paintHours: 0 },
  { code: 'AD-BSM', category: 'Glass, Paint & ADAS', description: 'BLIND-SPOT / SIDE OBSTACLE RADAR (BSM) REFLECTOR CALIBRATION', rrHours: 1.5, repairHours: 0, paintHours: 0 },
  { code: 'AD-CAM360', category: 'Glass, Paint & ADAS', description: '360° SURROUND CAMERA & LANE-KEEP STATIC/DYNAMIC AIM', rrHours: 1.8, repairHours: 0, paintHours: 0 },
  { code: 'AD-USS', category: 'Glass, Paint & ADAS', description: 'ULTRASONIC PARKING SENSOR (USS) CODING & HARNESS TEST', rrHours: 0.6, repairHours: 0, paintHours: 0 },

  // EV / Hybrid Australian Standard AS 5732:2022 Operations
  { code: 'EV-DEPOW', category: 'EV / Hybrid (AS 5732)', description: 'AS 5732:2022 HIGH-VOLTAGE BATTERY DE-POWER, LOTO & RE-INITIALISE', rrHours: 1.5, repairHours: 0, paintHours: 0 },
  { code: 'EV-THERM', category: 'EV / Hybrid (AS 5732)', description: 'EV HV BATTERY <60°C SPRAY-BOOTH BAKE THERMAL MONITOR (AS 5732)', rrHours: 0.8, repairHours: 0, paintHours: 0 },
  { code: 'EV-INSUL', category: 'EV / Hybrid (AS 5732)', description: 'POST-REPAIR HV INSULATION RESISTANCE & BMS SOH DIAGNOSTIC', rrHours: 0.8, repairHours: 0, paintHours: 0 },
  { code: 'EV-TRAY', category: 'EV / Hybrid (AS 5732)', description: 'UNDERBODY HV BATTERY SHIELD / SKID PLATE R&I & MICROMETER CHECK', rrHours: 1.4, repairHours: 0, paintHours: 0 },
  { code: 'EV-CHARGE', category: 'EV / Hybrid (AS 5732)', description: 'CCS2 CHARGE PORT FLAP, ACTUATOR & HV INTERLOCK INSPECTION', rrHours: 0.9, repairHours: 0, paintHours: 0 },
  { code: 'EV-PYRO', category: 'EV / Hybrid (AS 5732)', description: 'HV PYRO-FUSE / CONTACTOR DISCONNECT & CRASH-SIGNAL CLEAR', rrHours: 1.3, repairHours: 0, paintHours: 0 },
  { code: 'EV-COOL', category: 'EV / Hybrid (AS 5732)', description: 'EV BATTERY CHILLER / THERMAL COOLANT VACUUM BLEED & TEST', rrHours: 1.4, repairHours: 0, paintHours: 0 },
];

export function scaleLabourHours(baseHours: number, multiplier: number): number {
  if (baseHours <= 0) return 0;
  return Math.round(baseHours * multiplier * 10) / 10;
}
