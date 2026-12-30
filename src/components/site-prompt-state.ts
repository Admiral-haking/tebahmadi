export interface SitePromptOptions {
  message: string;
  title?: string;
  defaultValue?: string;
  placeholder?: string;
  type?: 'text' | 'password';
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  multiline?: boolean;
  submitLabel?: string;
}

export interface SitePromptRequest {
  id: number;
  options: SitePromptOptions;
}

interface PendingPrompt extends SitePromptRequest {
  resolve: (value: string | null) => void;
}

export function validateSitePromptValue(value: string, options: Pick<SitePromptOptions, 'required' | 'minLength' | 'maxLength'>) {
  const trimmedLength = value.trim().length;
  if (options.required && trimmedLength === 0) return 'این فیلد الزامی است.';
  if (options.minLength !== undefined && trimmedLength < options.minLength) {
    return `حداقل ${options.minLength.toLocaleString('fa-IR')} نویسه وارد کنید.`;
  }
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    return `حداکثر ${options.maxLength.toLocaleString('fa-IR')} نویسه وارد کنید.`;
  }
  return null;
}

export class SitePromptManager {
  private nextId = 0;
  private activeRequest: PendingPrompt | null = null;
  private queue: PendingPrompt[] = [];

  constructor(private readonly onActiveChange: (request: SitePromptRequest | null) => void) {}

  get current(): SitePromptRequest | null {
    if (!this.activeRequest) return null;
    return { id: this.activeRequest.id, options: this.activeRequest.options };
  }

  request(options: SitePromptOptions): Promise<string | null> {
    return new Promise((resolve) => {
      const request: PendingPrompt = { id: ++this.nextId, options, resolve };
      if (this.activeRequest) {
        this.queue.push(request);
        return;
      }
      this.activeRequest = request;
      this.onActiveChange(this.current);
    });
  }

  resolve(value: string | null) {
    if (!this.activeRequest) return;
    const finished = this.activeRequest;
    this.activeRequest = this.queue.shift() ?? null;
    finished.resolve(value);
    this.onActiveChange(this.current);
  }
}
