import { CommonModule } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { MessagingService } from "@bitwarden/common/platform/abstractions/messaging.service";
import {
  ButtonModule,
  CalloutModule,
  CardComponent,
  CheckboxModule,
  FormFieldModule,
  IconButtonModule,
  SectionComponent,
  SectionHeaderComponent,
  SelectModule,
  ToastService,
  TypographyModule,
} from "@bitwarden/components";

import { BrowserApi } from "../../../platform/browser/browser-api";
import { getClefStrings, ClefLocalizedStrings } from "../clef-i18n";
import { ClefSettingsService } from "../clef-settings.service";
import {
  CLEF_TEST_CONNECTION_COMMAND,
  ClefConnectionMode,
  ClefConnectionModes,
  ClefConnectionTestResult,
  ClefModels,
  ClefSettings,
  DEFAULT_CLEF_SETTINGS,
} from "../clef-types";

@Component({
  selector: "app-clef-settings-card",
  templateUrl: "./clef-settings-card.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    CalloutModule,
    CardComponent,
    CheckboxModule,
    FormFieldModule,
    IconButtonModule,
    SectionComponent,
    SectionHeaderComponent,
    SelectModule,
    TypographyModule,
  ],
})
export class ClefSettingsCardComponent implements OnInit {
  private readonly clefSettingsService = inject(ClefSettingsService, { optional: true });
  private readonly i18nService = inject(I18nService);
  private readonly messagingService = inject(MessagingService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly strings: Readonly<ClefLocalizedStrings> = getClefStrings(
    this.i18nService.translationLocale,
  );

  protected readonly ClefConnectionModes = ClefConnectionModes;
  protected readonly connectionMode = signal<ClefConnectionMode>(DEFAULT_CLEF_SETTINGS.connectionMode);
  protected readonly testingConnection = signal<boolean>(false);
  protected readonly testResult = signal<ClefConnectionTestResult | null>(null);

  protected readonly connectionModeOptions: ReadonlyArray<{
    name: string;
    value: ClefConnectionMode;
  }> = [
    { name: this.strings.connectionModeDirect, value: ClefConnectionModes.Direct },
    { name: this.strings.connectionModeWorker, value: ClefConnectionModes.Worker },
  ];

  protected readonly modelOptions: ReadonlyArray<{ name: string; value: string }> = [
    { name: "Clef-Flash (@cf/cloudflare/clef-flash) - Fast", value: ClefModels.ClefFlash },
    { name: "Clef (@cf/cloudflare/clef) - High Accuracy", value: ClefModels.Clef },
    { name: "Clef-2 (@cf/cloudflare/clef-2)", value: ClefModels.Clef2 },
  ];

  protected readonly clefForm = new FormGroup({
    enabled: new FormControl<boolean>(DEFAULT_CLEF_SETTINGS.enabled, { nonNullable: true }),
    connectionMode: new FormControl<ClefConnectionMode>(DEFAULT_CLEF_SETTINGS.connectionMode, {
      nonNullable: true,
    }),
    cloudflareAccountId: new FormControl<string>("", { nonNullable: true }),
    cloudflareApiToken: new FormControl<string>("", { nonNullable: true }),
    workerEndpointUrl: new FormControl<string>("", { nonNullable: true }),
    workerAuthToken: new FormControl<string>("", { nonNullable: true }),
    model: new FormControl<string>(DEFAULT_CLEF_SETTINGS.model, { nonNullable: true }),
    confidenceThreshold: new FormControl<number>(DEFAULT_CLEF_SETTINGS.confidenceThreshold, {
      nonNullable: true,
    }),
    enableDomCache: new FormControl<boolean>(DEFAULT_CLEF_SETTINGS.enableDomCache, {
      nonNullable: true,
    }),
    onlyEmptyFields: new FormControl<boolean>(DEFAULT_CLEF_SETTINGS.onlyEmptyFields, {
      nonNullable: true,
    }),
  });

  async ngOnInit(): Promise<void> {
    this.clefForm.controls.connectionMode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mode) => {
        this.connectionMode.set(mode);
        this.testResult.set(null);
      });

    if (!this.clefSettingsService) {
      return;
    }

    const current = await this.clefSettingsService.getSettings();
    this.connectionMode.set(current.connectionMode);
    this.clefForm.patchValue(current, { emitEvent: false });
  }

  protected buildSettingsSnapshot(): ClefSettings {
    const raw = this.clefForm.getRawValue();
    return {
      enabled: raw.enabled,
      connectionMode: raw.connectionMode,
      cloudflareAccountId: raw.cloudflareAccountId.trim(),
      cloudflareApiToken: raw.cloudflareApiToken.trim(),
      workerEndpointUrl: raw.workerEndpointUrl.trim(),
      workerAuthToken: raw.workerAuthToken.trim(),
      model: raw.model.trim() || ClefModels.ClefFlash,
      confidenceThreshold: Number(raw.confidenceThreshold),
      enableDomCache: raw.enableDomCache,
      onlyEmptyFields: raw.onlyEmptyFields,
    };
  }

  protected async saveSettings(): Promise<void> {
    if (!this.clefSettingsService) {
      return;
    }
    const saved = await this.clefSettingsService.saveSettings(this.buildSettingsSnapshot());
    this.clefForm.patchValue(saved, { emitEvent: false });
    this.connectionMode.set(saved.connectionMode);
    this.messagingService.send("bgUpdateContextMenu");
    this.toastService.showToast({
      variant: "success",
      title: null,
      message: this.strings.settingsSavedToast,
    });
  }

  protected async testConnection(): Promise<void> {
    const snapshot = this.buildSettingsSnapshot();
    if (this.clefSettingsService) {
      await this.clefSettingsService.saveSettings(snapshot);
    }
    this.testingConnection.set(true);
    this.testResult.set(null);

    try {
      const response = await BrowserApi.sendMessageWithResponse<{
        result?: ClefConnectionTestResult;
        error?: { message?: string };
      }>(CLEF_TEST_CONNECTION_COMMAND, { settings: snapshot });

      const outcome: ClefConnectionTestResult = response?.result ?? {
        ok: false,
        latencyMs: 0,
        message: response?.error?.message ?? this.strings.errorApiFailed,
      };
      this.testResult.set(outcome);
    } catch (error) {
      this.testResult.set({
        ok: false,
        latencyMs: 0,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.testingConnection.set(false);
    }
  }

  protected async clearCache(): Promise<void> {
    if (!this.clefSettingsService) {
      return;
    }
    await this.clefSettingsService.clearCache();
    this.toastService.showToast({
      variant: "success",
      title: null,
      message: this.strings.cacheClearedToast,
    });
  }
}
