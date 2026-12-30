'use client';

import { createContext, useCallback, useContext, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';

import { SitePromptManager, validateSitePromptValue, type SitePromptOptions, type SitePromptRequest } from './site-prompt-state';

type SitePrompt = (options: SitePromptOptions) => Promise<string | null>;
const SitePromptContext = createContext<SitePrompt | null>(null);

export function useSitePrompt() {
  const request = useContext(SitePromptContext);
  if (!request) throw new Error('useSitePrompt must be used within SitePromptProvider');
  return request;
}

function SitePromptForm({ request, resolve }: { request: SitePromptRequest; resolve: (value: string | null) => void }) {
  const { options } = request;
  const [value, setValue] = useState(options.defaultValue ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateSitePromptValue(value, options);
    if (validationError) {
      setError(validationError);
      return;
    }
    resolve(value);
  };

  return (
    <form onSubmit={submit} dir="rtl">
      <DialogTitle id="site-prompt-title" sx={{ pb: 0.75, fontWeight: 800 }}>{options.title ?? 'ورود اطلاعات'}</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        <Stack spacing={1.5}>
          <Typography id="site-prompt-message" variant="body2" color="text.secondary">{options.message}</Typography>
          <TextField
            autoFocus
            fullWidth
            value={value}
            type={options.type ?? 'text'}
            placeholder={options.placeholder}
            multiline={options.multiline}
            minRows={options.multiline ? 3 : undefined}
            error={Boolean(error)}
            helperText={error ?? ' '}
            onChange={(event) => { setValue(event.target.value); setError(null); }}
            inputProps={{ maxLength: options.maxLength, 'aria-label': options.title ?? 'ورود اطلاعات' }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button type="button" color="inherit" onClick={() => resolve(null)}>انصراف</Button>
        <Button type="submit" variant="contained">{options.submitLabel ?? 'تأیید'}</Button>
      </DialogActions>
    </form>
  );
}

export function SitePromptProvider({ children }: { children: ReactNode }) {
  const [activeRequest, setActiveRequest] = useState<SitePromptRequest | null>(null);
  const manager = useRef<SitePromptManager | null>(null);
  if (!manager.current) manager.current = new SitePromptManager(setActiveRequest);

  const request = useCallback<SitePrompt>((options) => manager.current!.request(options), []);
  const resolve = useCallback((value: string | null) => manager.current?.resolve(value), []);

  return (
    <SitePromptContext.Provider value={request}>
      {children}
      <Dialog
        open={Boolean(activeRequest)}
        onClose={() => resolve(null)}
        aria-labelledby="site-prompt-title"
        aria-describedby="site-prompt-message"
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 3, border: 1, borderColor: 'divider', boxShadow: 12 } }}
      >
        {activeRequest ? <SitePromptForm key={activeRequest.id} request={activeRequest} resolve={resolve} /> : null}
      </Dialog>
    </SitePromptContext.Provider>
  );
}
