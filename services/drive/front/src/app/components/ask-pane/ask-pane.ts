// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SafeHtml } from '@angular/platform-browser';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';

import { renderAnswer } from '../../helpers/markdown';
import type { AskMessage, AskScope, AskSource } from '../../services/ask.service';
import { AskService } from '../../services/ask.service';
import { FileIcon } from '../file-icon/file-icon';

interface ShownMessage extends AskMessage {
  html: SafeHtml | null;
}

const SUGGESTIONS = [
  'Summarize what’s here',
  'Which files mention a deadline?',
  'What are the open action items?',
];

/** The Ask Beacon side pane: a cited, streaming conversation about a folder or the selection. */
@Component({
  selector: 'app-ask-pane',
  imports: [FormsModule, ButtonModule, TooltipModule, FileIcon],
  templateUrl: './ask-pane.html',
  styleUrl: './ask-pane.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ask-pane',
    role: 'complementary',
    'aria-label': 'Ask Beacon',
    '(click)': 'onAnswerActivate($event)',
  },
})
export class AskPane {
  private readonly ask = inject(AskService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  public readonly scope = input.required<AskScope>();
  public readonly closed = output();

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  protected readonly question = signal('');
  protected readonly suggestions = SUGGESTIONS;
  protected readonly messages = computed<ShownMessage[]>(() =>
    (this.ask.conversations()[this.scope().key] ?? []).map((m) => ({
      ...m,
      // Sanitized by DOMPurify in renderAnswer; Angular's own sanitizer would strip the chip classes.
      html:
        m.role === 'assistant' && m.text
          ? this.sanitizer.bypassSecurityTrustHtml(renderAnswer(m.text, m.sources))
          : null,
    })),
  );
  protected readonly streaming = computed(() =>
    this.messages().some((m) => m.status === 'streaming'),
  );

  public constructor() {
    // Keeps the newest text in view while the answer streams in.
    effect(() => {
      this.messages();
      const el = this.scroller()?.nativeElement;
      if (el) {
        requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
      }
    });
  }

  protected send(text = this.question()): void {
    const question = text.trim();
    if (!question || this.streaming()) {
      return;
    }
    this.question.set('');
    void this.ask.ask(this.scope(), question);
  }

  protected onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  protected stop(): void {
    this.ask.stop(this.scope().key);
  }

  protected newConversation(): void {
    this.ask.clear(this.scope().key);
  }

  protected openSource(source: AskSource): void {
    void this.router.navigate(['/file', source.itemId]);
  }

  /** Citation chips are plain links in the rendered answer; route them in-app. */
  protected onAnswerActivate(event: Event): void {
    const link = (event.target as HTMLElement | null)?.closest('.text a');
    const href = link?.getAttribute('href');
    if (href?.startsWith('/')) {
      event.preventDefault();
      void this.router.navigateByUrl(href);
    }
  }
}
