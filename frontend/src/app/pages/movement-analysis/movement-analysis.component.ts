import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  BatchPredictionResponse,
  FeatureMeta,
  MovementPreset,
  PredictionResult,
} from '../../models/rehab.models';
import { RehabApiService } from '../../services/rehab-api.service';

interface SkeletonSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface SkeletonPoint {
  name: string;
  cx: number;
  cy: number;
  major: boolean;
}

const BONE_PAIRS: Array<[string, string]> = [
  ['Head', 'Neck'],
  ['Neck', 'SpineShoulder'],
  ['SpineShoulder', 'SpineMid'],
  ['SpineMid', 'SpineBase'],
  ['SpineShoulder', 'ShoulderLeft'],
  ['ShoulderLeft', 'ElbowLeft'],
  ['ElbowLeft', 'WristLeft'],
  ['WristLeft', 'HandLeft'],
  ['SpineShoulder', 'ShoulderRight'],
  ['ShoulderRight', 'ElbowRight'],
  ['ElbowRight', 'WristRight'],
  ['WristRight', 'HandRight'],
  ['SpineBase', 'HipLeft'],
  ['HipLeft', 'KneeLeft'],
  ['KneeLeft', 'AnkleLeft'],
  ['AnkleLeft', 'FootLeft'],
  ['SpineBase', 'HipRight'],
  ['HipRight', 'KneeRight'],
  ['KneeRight', 'AnkleRight'],
  ['AnkleRight', 'FootRight'],
];

const ALL_JOINT_NAMES = [
  'Head', 'Neck', 'SpineShoulder', 'SpineMid', 'SpineBase',
  'ShoulderLeft', 'ElbowLeft', 'WristLeft', 'HandLeft', 'HandTipLeft', 'ThumbLeft',
  'ShoulderRight', 'ElbowRight', 'WristRight', 'HandRight', 'HandTipRight', 'ThumbRight',
  'HipLeft', 'KneeLeft', 'AnkleLeft', 'FootLeft',
  'HipRight', 'KneeRight', 'AnkleRight', 'FootRight',
];

@Component({
  selector: 'app-movement-analysis',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './movement-analysis.component.html',
  styleUrl: './movement-analysis.component.css',
})
export class MovementAnalysisComponent implements OnInit {
  private readonly api = inject(RehabApiService);

  readonly mode = signal<'single' | 'batch'>('single');
  readonly loadingSchema = signal<boolean>(true);
  readonly predicting = signal<boolean>(false);
  readonly batchRunning = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  readonly featuresMeta = signal<FeatureMeta[]>([]);
  readonly presets = signal<MovementPreset[]>([]);
  readonly regions = signal<string[]>([]);
  readonly activeRegion = signal<string>('Key Features');
  readonly searchQuery = signal<string>('');

  readonly sampleName = signal<string>('Correct Rehabilitation Rep');
  readonly activePresetId = signal<string>('correct-rehab-rep');
  readonly featureValues = signal<Record<string, number>>({});
  readonly latestPrediction = signal<PredictionResult | null>(null);

  readonly batchText = signal<string>('');
  readonly batchResult = signal<BatchPredictionResponse | null>(null);

  readonly filterTabs = computed(() => ['Key Features', ...this.regions(), 'All 77']);

  readonly visibleFeatures = computed(() => {
    const all = this.featuresMeta();
    const tab = this.activeRegion();
    const q = this.searchQuery().trim().toLowerCase();

    let list = all;
    if (tab === 'Key Features') {
      list = [...all].sort((a, b) => b.importance_pct - a.importance_pct).slice(0, 18);
    } else if (tab !== 'All 77') {
      list = all.filter((f) => f.region === tab);
    }

    if (q) {
      list = all.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.joint.toLowerCase().includes(q) ||
          f.region.toLowerCase().includes(q)
      );
    }
    return list;
  });

  readonly skeletonGeometry = computed(() => {
    const vals = this.featureValues();
    if (!Object.keys(vals).length) {
      return { segments: [] as SkeletonSegment[], points: [] as SkeletonPoint[] };
    }

    const rawPoints: Record<string, { x: number; y: number }> = {};
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const joint of ALL_JOINT_NAMES) {
      const x = Number(vals[`${joint}_x`] ?? 0);
      const y = Number(vals[`${joint}_y`] ?? 0);
      rawPoints[joint] = { x, y };
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }

    const spanX = Math.max(0.25, maxX - minX);
    const spanY = Math.max(0.4, maxY - minY);
    const scale = Math.min(150 / spanX, 195 / spanY);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const project = (p: { x: number; y: number }) => ({
      cx: Math.round((120 + (p.x - centerX) * scale) * 10) / 10,
      cy: Math.round((130 - (p.y - centerY) * scale) * 10) / 10,
    });

    const mapped: Record<string, { cx: number; cy: number }> = {};
    for (const joint of ALL_JOINT_NAMES) {
      mapped[joint] = project(rawPoints[joint]);
    }

    const segments: SkeletonSegment[] = BONE_PAIRS.map(([a, b]) => ({
      x1: mapped[a].cx,
      y1: mapped[a].cy,
      x2: mapped[b].cx,
      y2: mapped[b].cy,
    }));

    const points: SkeletonPoint[] = ALL_JOINT_NAMES.map((joint) => ({
      name: joint,
      cx: mapped[joint].cx,
      cy: mapped[joint].cy,
      major: !joint.includes('Tip') && !joint.includes('Thumb'),
    }));

    return { segments, points };
  });

  ngOnInit(): void {
    this.loadSchema();
  }

  loadSchema(): void {
    this.loadingSchema.set(true);
    this.errorMessage.set('');
    this.api.getFeatures().subscribe({
      next: (res) => {
        this.featuresMeta.set(res.features);
        this.presets.set(res.presets);
        this.regions.set(res.regions);
        this.loadingSchema.set(false);

        const draft = this.api.activeDraftSample();
        if (draft) {
          this.sampleName.set(draft.sampleName);
          this.featureValues.set({ ...draft.features });
          this.activePresetId.set('custom');
          this.api.activeDraftSample.set(null);
          this.runPrediction();
        } else if (res.presets.length > 0) {
          this.applyPreset(res.presets[0], true);
        } else {
          this.resetToMedian();
        }
      },
      error: () => {
        this.loadingSchema.set(false);
        this.errorMessage.set(
          'Could not connect to the Flask backend on http://127.0.0.1:5000. Start the backend server to run live predictions.'
        );
      },
    });
  }

  applyPreset(preset: MovementPreset, autoRun = false): void {
    this.activePresetId.set(preset.id);
    this.sampleName.set(preset.name);
    this.featureValues.set({ ...preset.features });
    this.errorMessage.set('');
    if (autoRun) {
      this.runPrediction(false);
    }
  }

  resetToMedian(): void {
    const next: Record<string, number> = {};
    for (const f of this.featuresMeta()) {
      next[f.name] = f.range.median;
    }
    this.activePresetId.set('median');
    this.sampleName.set('Median Reference Posture');
    this.featureValues.set(next);
  }

  perturbValues(): void {
    const next = { ...this.featureValues() };
    for (const f of this.featuresMeta()) {
      if (f.name === 'gesture_label') continue;
      const spread = Math.max(0.02, f.range.p90 - f.range.p10);
      const delta = (Math.random() - 0.5) * 0.28 * spread;
      next[f.name] = Number((Number(next[f.name] ?? f.range.median) + delta).toFixed(4));
    }
    this.activePresetId.set('custom');
    this.sampleName.set('Perturbed Movement Sample');
    this.featureValues.set(next);
  }

  updateFeatureValue(name: string, rawValue: number | string): void {
    const parsed = Number(rawValue);
    this.featureValues.update((prev) => ({
      ...prev,
      [name]: Number.isFinite(parsed) ? parsed : 0,
    }));
    this.activePresetId.set('custom');
  }

  runPrediction(saveToHistory = true): void {
    this.predicting.set(true);
    this.errorMessage.set('');
    this.api
      .predict(this.featureValues(), this.sampleName().trim() || 'Movement Analysis', saveToHistory)
      .subscribe({
        next: (res) => {
          this.latestPrediction.set(res);
          this.predicting.set(false);
        },
        error: (err) => {
          this.predicting.set(false);
          this.errorMessage.set(err?.error?.error || 'Prediction request failed.');
        },
      });
  }

  loadSampleCsv(): void {
    const presets = this.presets();
    const feats = this.featuresMeta().map((f) => f.name);
    if (!presets.length || !feats.length) return;
    const header = ['sample_name', ...feats].join(',');
    const rows = presets.map((p) => {
      const vals = feats.map((name) => p.features[name] ?? 0);
      return [`"${p.name}"`, ...vals].join(',');
    });
    this.batchText.set([header, ...rows].join('\n'));
  }

  onCsvFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.batchText.set(String(reader.result || ''));
    };
    reader.readAsText(file);
  }

  runBatch(): void {
    const raw = this.batchText().trim();
    if (!raw) {
      this.errorMessage.set('Paste CSV or JSON rows, or load the 3-preset sample CSV first.');
      return;
    }

    this.batchRunning.set(true);
    this.errorMessage.set('');

    let payload: { samples?: Array<Record<string, number>>; csv?: string; save_to_history: boolean };
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        const samples = Array.isArray(parsed) ? parsed : parsed.samples;
        payload = { samples, save_to_history: true };
      } catch {
        this.batchRunning.set(false);
        this.errorMessage.set('Invalid JSON format in batch input.');
        return;
      }
    } else {
      payload = { csv: raw, save_to_history: true };
    }

    this.api.predictBatch(payload).subscribe({
      next: (res) => {
        this.batchResult.set(res);
        this.batchRunning.set(false);
      },
      error: (err) => {
        this.batchRunning.set(false);
        this.errorMessage.set(err?.error?.error || 'Batch prediction failed.');
      },
    });
  }

  formatDeviation(val: number): string {
    return val >= 0 ? `+${val.toFixed(4)}` : val.toFixed(4);
  }
}
