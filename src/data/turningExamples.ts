import { DialectId } from "../parser/dialects/types";
export interface Example { name: string; dialect: DialectId; code: string }
const tail = "\nG0 X100 Z100\nM30";
export const TURN_EXAMPLES: Example[] = [
  { name: "Fanuc G72 — торцеве чорнове", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X62 Z2
G72 W2 R0.5
G72 P10 Q40 U0.2 W0.1 F0.2
N10 G0 Z-20
N20 G1 X40 F0.15
N30 G1 Z-10
N40 G1 X0
G70 P10 Q40${tail}` },
  { name: "Fanuc G73 — повтор контуру (поковка)", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X70 Z5
G73 U6 W2 R3
G73 P10 Q40 U0.4 W0.1 F0.25
N10 G0 X20 Z1
N20 G1 Z-20 F0.15
N30 G1 X40 Z-30
N40 G1 X60 Z-45
G70 P10 Q40${tail}` },
  { name: "Fanuc G71 тип II — контур з канавкою", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X62 Z2
G71 U2 R0.5
G71 P10 Q80 U0.4 W0.1 F0.25
N10 G0 X20 Z1
N20 G1 Z-10 F0.15
N30 G1 X30
N40 G1 X24 Z-15
N50 G1 Z-25
N60 G1 X40 Z-30
N70 G1 Z-40
N80 G1 X60
G70 P10 Q80${tail}` },
  { name: "Fanuc U/W — інкрементальні рухи", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X40 Z2
G1 Z0 F0.2
G1 U-10 W-5
G1 U0 W-20
G1 U10${tail}` },
  { name: "Siemens CYCLE95 VARI=9 (повздовжнє, комплексне)", dialect: "siemens", code: `G90 G18 DIAMON
T1
S800 M3
G0 X62 Z2
CYCLE95("CONT:END",2,0.1,0.2,0.2,0.25,0.15,0.1,9,0,0,1)${tail}
CONT:
G0 X20
G1 Z-20
G1 X40 Z-30
G1 Z-50
G1 X60
END:` },
  { name: "Siemens CYCLE95 VARI=10 (торець, розлом стружки)", dialect: "siemens", code: `G90 G18 DIAMON
T1
S800 M3
G0 X62 Z2
CYCLE95("CONT:END",2,0.1,0.2,0.2,0.25,0.15,0.1,10,0.2,5,1)${tail}
CONT:
G0 Z-20
G1 X40
G1 Z-10
G1 X0
END:` },
  { name: "Siemens CYCLE95 VARI=3 (розточування)", dialect: "siemens", code: `G90 G18 DIAMON
T1
S800 M3
G0 X10 Z2
CYCLE95("CONT:END",1,0.1,0.2,0.2,0.2,0.1,0.1,3,0,0,1)${tail}
CONT:
G0 X30
G1 Z-20
G1 X20
G1 Z-30
END:` },
  { name: "Fagor G69 — чорнове вздовж Z", dialect: "fagor", code: `G90
T1
S800 M3
G0 X62 Z2
G69 X62 Z2 C2 D0.5 L0.4 M0.1 F0.25 H0.1 S10 E40
N10 G0 X20
N20 G1 Z-20
N25 G1 X40 Z-30
N30 G1 Z-50
N40 G1 X60${tail}` },
  { name: "Fagor G68 — чорнове вздовж X", dialect: "fagor", code: `G90
T1
S800 M3
G0 X62 Z2
G68 X62 Z2 C2 D0.5 L0.2 M0.1 F0.2 H0.1 S10 E40
N10 G0 Z-20
N20 G1 X40
N30 G1 Z-10
N40 G1 X0${tail}` },
  { name: "Fanuc G71 розточування (U<0)", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X10 Z2
G71 U1 R0.5
G71 P10 Q40 U-0.4 W0.1 F0.2
N10 G0 X30
N20 G1 Z-20 F0.15
N30 G1 X20
N40 G1 Z-30
G70 P10 Q40
G0 Z5
G0 X100 Z100
M30` },
  { name: "Siemens CYCLE95 VARI=4 (внутрішнє торцеве)", dialect: "siemens", code: `G90 G18 DIAMON
T1
S800 M3
G0 X10 Z2
CYCLE95("CONT:END",2,0.1,0.2,0.2,0.2,0.1,0.1,4,0,0,1)${tail}
CONT:
G0 Z-20
G1 X40
G1 Z-10
G1 X60
END:` },
  { name: "Розточування вручну + явний TOOL=BORING", dialect: "fanuc", code: `G21 G90 G18
T1
S800 M3
G0 X12 Z2
G1 Z-25 F0.15
G1 X10
G0 Z2
G0 X16
G1 Z-25 F0.15
G1 X10
G0 Z2
G0 X20
G1 Z-25 F0.15
G1 X10
G0 Z2${tail}` },
];

const STOCKS = ["D=60 L=60", "D=64 L=50", "D=60 L=50", "D=40 L=30", "D=60 L=60", "D=60 L=40", "D=60 L=40 ID=10", "D=60 L=60", "D=60 L=40", "D=60 L=40 ID=10", "D=80 L=40 ID=10", "D=60 L=40 ID=10 TOOL=BORING"];
TURN_EXAMPLES.forEach((x, i) => { x.code = `; STOCK ${STOCKS[i]}\n` + x.code; });
