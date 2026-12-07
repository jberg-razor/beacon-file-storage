// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';

import { AutoSelectDirective } from '../../directives/auto-select.directive';
import { nameProblem } from '../../helpers/format';
import { DriveApi } from '../../services/drive-api.service';
import { DriveStore } from '../../services/drive-store.service';
import { ItemActionsService } from '../../services/item-actions.service';

function validName(control: AbstractControl<string>): ValidationErrors | null {
  const problem = nameProblem(control.value);
  return problem ? { name: problem } : null;
}

/** Asks for the new document's name up front, then opens it in the editor. */
@Component({
  selector: 'app-new-document-dialog',
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule, AutoSelectDirective],
  templateUrl: './new-document-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewDocumentDialog implements OnInit {
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly actions = inject(ItemActionsService);
  private readonly router = inject(Router);

  public readonly format = input.required<'md' | 'txt'>();
  public readonly parentId = input<string | null>(null);
  public readonly folderName = input('My Drive');
  public readonly closed = output();

  protected readonly visible = signal(true);
  protected readonly saving = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.maxLength(250), validName]],
  });

  public ngOnInit(): void {
    this.form.controls.name.setValue(this.format() === 'md' ? 'New document' : 'New text document');
  }

  protected nameError(): string | null {
    const control = this.form.controls.name;
    if (!control.touched || control.valid) {
      return null;
    }
    const errors = control.errors ?? {};
    if (typeof errors['name'] === 'string') {
      return errors['name'];
    }
    return errors['maxlength'] ? 'Use a shorter name.' : 'Type a name.';
  }

  protected async create(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }
    this.saving.set(true);
    let name = this.form.controls.name.value.trim();
    const suffix = `.${this.format()}`;
    if (name.toLowerCase().endsWith(suffix)) {
      name = name.slice(0, -suffix.length);
    }
    try {
      const item = await this.api.items.createDriveDocument({
        createDocumentRequest: {
          parentId: this.parentId(),
          name: `${name}${suffix}`,
          format: this.format(),
        },
      });
      this.store.notifyChanged();
      this.close();
      await this.router.navigate(['/file', item.id, 'edit']);
    } catch (err) {
      await this.actions.reportError(err, 'The document couldn’t be created.');
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.visible.set(false);
    this.closed.emit();
  }
}
