# PLC-Based Automated Piston Assembly & Inspection System

**Live Simulation:** https://jamkhandiamaan.github.io/piston-simulation/

**Target Engine:** TVS Apache RTR 160 (159.7 cc, single-cylinder, 4-stroke, bore 62.0 mm × stroke 57.8 mm)  
**Course:** Programming Industrial Automation Systems — 3rd-Year Mechanical Engineering, KLE Technological University, Hubli

A browser-based, offline-capable 3D simulation built with **Vite + TypeScript + Three.js** that demonstrates a deterministic 10 ms scan-based PLC controlling an automated piston sub-assembly and inspection line, while keeping component loading, final collection, and NG rework manual.

---

## 1. How to Run

After installing dependencies once, the entire application runs **100% offline** (no CDN links or backend required).

```bash
# 1. Install dependencies
npm install

# 2. Run in development mode
npm run dev

# 3. Run PLC engine unit tests
npm test

# 4. Build static production bundle (dist/) and preview offline
npm run build
npx vite preview
```

---

## 2. Keyboard Shortcuts

| Key | Action |
|---|---|
| `1` – `6` | Smooth camera presets (1: Overview, 2: Feeding & Detection, 3: Assembly Press, 4: Inspection, 5: Sorting & Bins, 6: Control Cabinet & HMI) |
| `F` | Toggle **Follow-part** camera tracking |
| `T` | Start / Stop the **90-second Guided Demo Tour** |
| `P` | Toggle the **PLC Program (Structured Text)** drawer |
| `L` | Toggle 3D station labels (`CSS2DRenderer`) |
| `H` | Toggle the Keyboard Shortcuts help overlay |
| `Shift+F` | Toggle Fullscreen presentation mode |

---

## 3. PLC I/O Allocation Table

### Inputs (`Plant → PLC`)

| Address | Symbol | Meaning | Logic |
|---|---|---|---|
| `%IX0.0` | `I_Start` | Start push button | NO |
| `%IX0.1` | `I_Stop` | Stop push button | NC (`TRUE` when released) |
| `%IX0.2` | `I_EStop` | Emergency stop mushroom | NC (`TRUE` when released) |
| `%IX0.3` | `I_Reset` | Fault reset push button | NO |
| `%IX0.4` | `I_PartDetect` | Photoelectric piston detection | NO |
| `%IX0.5` | `I_AtStopper` | Piston at stopper position sensor | NO |
| `%IX0.6` | `I_ClampClosed` | Clamp closed limit switch | NO |
| `%IX0.7` | `I_ClampOpen` | Clamp open limit switch | NO |
| `%IX1.0` | `I_RingDown` | Ring press at bottom limit switch | NO |
| `%IX1.1` | `I_RingUp` | Ring press at top limit switch | NO |
| `%IX1.2` | `I_PinFwd` | Pin cylinder forward limit switch | NO |
| `%IX1.3` | `I_PinBack` | Pin cylinder back limit switch | NO |
| `%IX1.4` | `I_AtInspect` | Piston at inspection station | NO |
| `%IX1.5` | `I_RingPresent` | Ring presence sensor | NO |
| `%IX1.6` | `I_PinPresent` | Gudgeon pin presence sensor | NO |
| `%IX1.7` | `I_AtReject` | Piston at reject station | NO |
| `%IX2.0` | `I_RejectFwd` | Reject cylinder extended limit switch | NO |
| `%IX2.1` | `I_PartInBin` | Bin entry sensor | NO |

### Outputs (`PLC → Plant`)

| Address | Symbol | Meaning |
|---|---|---|
| `%QX0.0` | `Q_Feeder` | Bowl feeder release solenoid (300 ms pulse) |
| `%QX0.1` | `Q_Conveyor` | Conveyor 24 V DC gear motor contactor |
| `%QX0.2` | `Q_Stopper` | Pneumatic stopper cylinder solenoid |
| `%QX0.3` | `Q_Clamp` | Pneumatic clamp cylinder solenoid |
| `%QX0.4` | `Q_RingPress` | Ring assembly press cylinder down |
| `%QX0.5` | `Q_PinInsert` | Pin insertion cylinder forward |
| `%QX0.6` | `Q_InspectTrig` | Vision camera trigger & inspection light |
| `%QX0.7` | `Q_Reject` | Pneumatic reject cylinder extend |
| `%QX1.0` | `Q_LampGreen` | Signal tower green (running / OK) |
| `%QX1.1` | `Q_LampAmber` | Signal tower amber (idle / stopped) |
| `%QX1.2` | `Q_LampRed` | Signal tower red (fault flash / NG pulse) |
| `%QX1.3` | `Q_Buzzer` | Panel fault / NG audible buzzer |

---

## 4. Mapping to a Real CODESYS V3.5 Project (Viva Guide)

1. **Strict Plant/PLC Decoupling (`src/plc/` vs `src/plant/`):**
   In the codebase, `PlcRuntime` (`src/plc/program.ts`) has zero references to Three.js or the 3D scene. On every **10 ms** cyclic tick, `main.ts` reads sensor states from `PlantSimulation.step()` into `PlcInputs`, runs `plc.scan(inputs)`, and feeds the resulting `PlcOutputs` back to the physical actuators—exactly mirroring a real PLC's process input image (`PII`) and process output image (`PIQ`).
2. **Task Configuration:**
   In CODESYS V3.5, `PRG_PistonAssembly` is assigned to a **Cyclic Task** with `Interval = t#10ms`. Every scan executes: *Read Inputs → Execute Program → Write Outputs*.
3. **Global Variable List (`GVL`) & Hardware I/O Mapping:**
   The `AT %IX...` and `AT %QX...` declarations shown in the **ST Code Drawer (`P`)** map directly to digital I/O channels on a CODESYS SoftPLC / Raspberry Pi / industrial PLC I/O slice.
4. **IEC 61131-3 Function Blocks (`src/plc/blocks.ts`):**
   `TON` (on-delay timer), `CTU` (up-counter), and `R_TRIG` (rising-edge detector) match standard IEC 61131-3 behavior for feeder pulsing, press dwell times (`1.0 s` / `0.8 s`), inspection window (`1.2 s`), step watchdog (`8.0 s`), and OK/NG part counting.
5. **Fail-Safe NC Wiring & Watchdog Interlocks:**
   `I_Stop` (`%IX0.1`) and `I_EStop` (`%IX0.2`) use **Normally Closed (NC)** fail-safe logic so a broken wire or depressed mushroom immediately opens the circuit (`FALSE`). E-Stop drops all outputs immediately; Stop finishes the active piston cleanly; the 8-second `tonWatchdog` catches jams or sensor failures and locks out the line until `I_Reset` is pressed with E-Stop released.
