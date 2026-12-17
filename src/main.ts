import './style.css';
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { CameraController } from './plant/cameraController.ts';
import { PlantSimulation } from './plant/plant.ts';
import { CAMERA_PRESETS } from './plant/types.ts';
import { createDefaultInputs, createDefaultOutputs, type PlcInputs, type PlcOutputs } from './plc/io.ts';
import { PlcRuntime } from './plc/program.ts';
import { BuzzerAudio } from './ui/buzzerAudio.ts';
import { CodePanel } from './ui/codePanel.ts';
import { HmiPanel } from './ui/hmiPanel.ts';
import { IoPanel } from './ui/ioPanel.ts';
import { LadderPanel } from './ui/ladderPanel.ts';
import { StageBanner, TimingChart } from './ui/stageBanner.ts';
import { GuidedTour, HelpOverlay, InspectionPopup } from './ui/tourOverlay.ts';

function main(): void {
  const app = document.getElementById('app');
  if (!app) return;

  // Core simulation engines (strictly separated via I/O image)
  const plc = new PlcRuntime();
  const plant = new PlantSimulation();
  const audio = new BuzzerAudio();

  let simSpeed = 1;
  let labelsVisible = true;
  let ladderOpen = false;
  let codeOpen = false;
  let helpOpen = false;
  let plcAccumMs = 0;
  let lastInputs: PlcInputs = createDefaultInputs();
  let lastOutputs: PlcOutputs = createDefaultOutputs();

  // Root layout grid
  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const workspace = document.createElement('div');
  workspace.className = 'workspace-row';

  const centerStage = document.createElement('main');
  centerStage.className = 'viewport-stage';

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'canvas-wrap';

  // Three.js WebGLRenderer + CSS2DRenderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  canvasWrap.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'label-layer';
  canvasWrap.appendChild(labelRenderer.domElement);

  const cameraCtrl = new CameraController(renderer.domElement, 16 / 9);

  // Helper pulse function for tour / programmatic Start & Reset
  const pulseButton = (btn: 'start' | 'stop' | 'reset', durationMs = 140) => {
    plant.setButtonState(btn, true);
    window.setTimeout(() => plant.setButtonState(btn, false), durationMs);
  };

  // UI Panels
  const ioPanel = new IoPanel();
  const timingChart = new TimingChart();
  const inspectPopup = new InspectionPopup();
  plant.onInspectionResult((ev) => inspectPopup.show(ev));

  const ladderPanel = new LadderPanel(plc.getLadderEngine().getRungs(), () => {
    ladderOpen = false;
    ladderPanel.setOpen(false);
    syncToolbarStates();
  });

  const codePanel = new CodePanel(() => {
    codeOpen = false;
    codePanel.setOpen(false);
    syncToolbarStates();
  });

  const helpOverlay = new HelpOverlay(() => {
    helpOpen = false;
    helpOverlay.setOpen(false);
  });

  // Camera Preset Bar
  const camBar = document.createElement('div');
  camBar.className = 'camera-bar';
  const presetBtns = new Map<number, HTMLButtonElement>();
  for (const preset of CAMERA_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = preset.id === 1 ? 'cam-btn active' : 'cam-btn';
    btn.innerHTML = `<span class="cam-key">${preset.key}</span>${preset.name}`;
    btn.addEventListener('click', () => selectPreset(preset.id));
    presetBtns.set(preset.id, btn);
    camBar.appendChild(btn);
  }
  const followBtn = document.createElement('button');
  followBtn.type = 'button';
  followBtn.className = 'cam-btn follow-btn';
  followBtn.innerHTML = `<span class="cam-key">F</span>Follow part`;
  followBtn.addEventListener('click', () => toggleFollowPart());
  camBar.appendChild(followBtn);

  function selectPreset(id: number): void {
    cameraCtrl.goToPreset(id);
    for (const [pid, btn] of presetBtns) {
      btn.classList.toggle('active', pid === id);
    }
    followBtn.classList.remove('active');
  }

  function toggleFollowPart(): void {
    const next = !cameraCtrl.isFollowingPart();
    cameraCtrl.setFollowPart(next);
    followBtn.classList.toggle('active', next);
    if (next) {
      for (const btn of presetBtns.values()) btn.classList.remove('active');
    } else {
      const pid = cameraCtrl.getActivePresetId();
      for (const [id, btn] of presetBtns) btn.classList.toggle('active', id === pid);
    }
  }

  const tour = new GuidedTour({
    onStartLine: () => {
      if (plant.isEStopActive()) plant.setEStop(false);
      if (plc.xFault) {
        pulseButton('reset');
        window.setTimeout(() => {
          plc.setMode('AUTO');
          pulseButton('start');
        }, 180);
      } else {
        plc.setMode('AUTO');
        pulseButton('start');
      }
    },
    onResetFault: () => {
      if (plant.isEStopActive()) plant.setEStop(false);
      pulseButton('reset');
    },
    onSetPreset: (id) => selectPreset(id),
    onInjectDefect: (type) => plant.injectFault(type),
    onSetSpeed: (s) => {
      simSpeed = s;
    },
    onStopTour: () => syncToolbarStates(),
  });

  const stageBanner = new StageBanner({
    onToggleLabels: () => {
      labelsVisible = !labelsVisible;
      plant.setLabelsVisible(labelsVisible);
      syncToolbarStates();
    },
    onToggleLadder: () => {
      ladderOpen = !ladderOpen;
      if (ladderOpen && codeOpen) {
        codeOpen = false;
        codePanel.setOpen(false);
      }
      ladderPanel.setOpen(ladderOpen);
      syncToolbarStates();
    },
    onToggleCode: () => {
      codeOpen = !codeOpen;
      if (codeOpen && ladderOpen) {
        ladderOpen = false;
        ladderPanel.setOpen(false);
      }
      codePanel.setOpen(codeOpen);
      syncToolbarStates();
    },
    onToggleTour: () => {
      if (tour.isActive()) {
        tour.stop();
      } else {
        tour.start();
      }
      syncToolbarStates();
    },
    onToggleHelp: () => {
      helpOpen = !helpOpen;
      helpOverlay.setOpen(helpOpen);
    },
    onToggleFullscreen: () => toggleFullscreen(),
  });

  const hmiPanel = new HmiPanel({
    onButtonPress: (btn, pressed) => {
      audio.unlock();
      plant.setButtonState(btn, pressed);
    },
    onToggleEStop: () => {
      audio.unlock();
      plant.setEStop(!plant.isEStopActive());
    },
    onModeChange: (mode) => plc.setMode(mode),
    onSpeedChange: (speed) => {
      simSpeed = speed;
    },
    onInjectFault: (type) => plant.injectFault(type),
    onRandomDefectRateChange: (rate) => {
      plant.randomDefectRate = rate;
    },
    onResetCounters: () => plc.resetCounters(),
  });

  function syncToolbarStates(): void {
    stageBanner.setToggleStates({
      labels: labelsVisible,
      ladder: ladderOpen,
      code: codeOpen,
      tour: tour.isActive(),
    });
  }

  function toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  // Assemble DOM
  centerStage.append(
    canvasWrap,
    camBar,
    inspectPopup.element,
    tour.element,
    timingChart.element
  );

  workspace.append(ioPanel.element, centerStage, hmiPanel.element);
  shell.append(stageBanner.element, workspace, ladderPanel.element, codePanel.element);
  app.append(shell, helpOverlay.element);

  // Unlock Web Audio on first user interaction
  const unlockOnce = () => {
    audio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce);
  window.addEventListener('keydown', unlockOnce);

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }

    if (e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (e.key >= '1' && e.key <= '6') {
      selectPreset(Number(e.key));
      return;
    }

    switch (e.key.toLowerCase()) {
      case 'f':
        toggleFollowPart();
        break;
      case 'l':
        labelsVisible = !labelsVisible;
        plant.setLabelsVisible(labelsVisible);
        syncToolbarStates();
        break;
      case 'd':
        ladderOpen = !ladderOpen;
        if (ladderOpen && codeOpen) {
          codeOpen = false;
          codePanel.setOpen(false);
        }
        ladderPanel.setOpen(ladderOpen);
        syncToolbarStates();
        break;
      case 'p':
        codeOpen = !codeOpen;
        if (codeOpen && ladderOpen) {
          ladderOpen = false;
          ladderPanel.setOpen(false);
        }
        codePanel.setOpen(codeOpen);
        syncToolbarStates();
        break;
      case 't':
        if (tour.isActive()) tour.stop();
        else tour.start();
        syncToolbarStates();
        break;
      case 'h':
        helpOpen = !helpOpen;
        helpOverlay.setOpen(helpOpen);
        break;
      case 'escape':
        if (helpOpen) {
          helpOpen = false;
          helpOverlay.setOpen(false);
        }
        break;
    }
  });

  // ResizeObserver for crisp canvas sizing across 1920x1080, 1366x768, and drawer toggles
  const handleResize = () => {
    const rect = canvasWrap.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    renderer.setSize(w, h, false);
    labelRenderer.setSize(w, h);
    cameraCtrl.resize(w, h);
  };
  const ro = new ResizeObserver(handleResize);
  ro.observe(canvasWrap);
  window.addEventListener('resize', handleResize);
  handleResize();

  // Main animation & deterministic 10 ms PLC scan loop
  let prevTime = performance.now();
  function animate(now: number): void {
    requestAnimationFrame(animate);

    const realDtSec = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    tour.update(realDtSec);

    const simDtMs = realDtSec * 1000 * simSpeed;
    plcAccumMs += simDtMs;

    // Cap catch-up scans per frame so tab throttling never freezes UI
    let scansThisFrame = 0;
    while (plcAccumMs >= PlcRuntime.SCAN_MS && scansThisFrame < 40) {
      lastInputs = plant.step(PlcRuntime.SCAN_MS / 1000, lastOutputs);
      lastOutputs = plc.scan(lastInputs);
      plant.notifyPlcFaultState(plc.xFault);
      timingChart.record(plc.getDiagnostics().simTimeMs, lastOutputs);
      plcAccumMs -= PlcRuntime.SCAN_MS;
      scansThisFrame += 1;
    }

    const diag = plc.getDiagnostics();
    audio.setBuzzer(lastOutputs.Q_Buzzer);

    // Update UI panels
    stageBanner.update(diag.stageIndex, diag.fault);
    ioPanel.update(lastInputs, lastOutputs, now);
    hmiPanel.update(diag, plant.isEStopActive(), simSpeed, plant.faultQueue);
    ladderPanel.update(plc.getLadderSnapshot(), diag.step, now);
    codePanel.update(diag.step);
    timingChart.draw(diag.simTimeMs);

    // Update camera & render 3D + CSS2D labels
    cameraCtrl.update(realDtSec, plant.getActivePistonPosition());
    renderer.render(plant.scene, cameraCtrl.camera);
    labelRenderer.render(plant.scene, cameraCtrl.camera);
  }

  requestAnimationFrame(animate);
}

main();
