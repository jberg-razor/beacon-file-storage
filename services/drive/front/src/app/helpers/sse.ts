// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Incremental parser for a text/event-stream body. Feed it decoded chunks as they arrive; it
 * returns each complete event, keeping a partial one until the rest of it arrives.
 */
export class SseParser {
  private buffer = '';
  private event = '';
  private data: string[] = [];

  public feed(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const out: SseEvent[] = [];
    let newline: number;
    while ((newline = this.nextLineEnd()) >= 0) {
      let line = this.buffer.slice(0, newline);
      const skip = this.buffer[newline] === '\r' && this.buffer[newline + 1] === '\n' ? 2 : 1;
      this.buffer = this.buffer.slice(newline + skip);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      const event = this.processLine(line);
      if (event) {
        out.push(event);
      }
    }
    return out;
  }

  /** Dispatches an event left without its closing blank line when the stream ends. */
  public end(): SseEvent[] {
    const out = this.feed('');
    if (this.buffer.length > 0) {
      const event = this.processLine(this.buffer);
      this.buffer = '';
      if (event) {
        out.push(event);
      }
    }
    const last = this.dispatch();
    if (last) {
      out.push(last);
    }
    return out;
  }

  private nextLineEnd(): number {
    const lf = this.buffer.indexOf('\n');
    const cr = this.buffer.indexOf('\r');
    // A lone CR at the very end may be the first half of a CRLF still in flight.
    if (cr >= 0 && (lf < 0 || cr < lf)) {
      return cr === this.buffer.length - 1 ? -1 : cr;
    }
    return lf;
  }

  private processLine(line: string): SseEvent | null {
    if (line === '') {
      return this.dispatch();
    }
    if (line.startsWith(':')) {
      return null;
    }
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }
    if (field === 'event') {
      this.event = value;
    } else if (field === 'data') {
      this.data.push(value);
    }
    return null;
  }

  private dispatch(): SseEvent | null {
    if (this.data.length === 0) {
      this.event = '';
      return null;
    }
    const event = { event: this.event || 'message', data: this.data.join('\n') };
    this.event = '';
    this.data = [];
    return event;
  }
}
