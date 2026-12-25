'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import useSWR from 'swr';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  CircularProgress,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import Grid from '@mui/material/Grid';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { toast } from 'sonner';

import { Form, Field } from '@/components/hook-form';
import Splash from '@/components/splash';
import { slidePlacements, slideRatios, slideFits } from '@/content/slide-presentation';

type SlideListItem = {
  id: string;
  mediaId?: string;
  mediaDesktopId?: string;
  mediaMobileId?: string;
  href: string;
  createdAt?: string;
  placement?: typeof slidePlacements[number];
  ratio?: typeof slideRatios[number];
  fit?: typeof slideFits[number];
  enabled?: boolean;
  priority?: number;
};

type SlideResponse = {
  data?: SlideListItem[];
};

function placementLabel(placement?: SlideListItem['placement']) {
  if (placement === 'right') return 'سمت راست';
  if (placement === 'left') return 'سمت چپ';
  return 'اسلاید اصلی';
}

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const slideFormSchema = z.object({
  mediaDesktopId: z
    .string()
    .trim()
    .min(1, 'تصویر دسکتاپ الزامی است')
    .regex(objectIdRegex, 'شناسه تصویر دسکتاپ معتبر نیست'),
  mediaMobileId: z
    .string()
    .trim()
    .refine((value) => !value || objectIdRegex.test(value), {
      message: 'شناسه تصویر موبایل معتبر نیست',
    })
    .optional(),
  href: z
    .string()
    .trim()
    .min(1, 'لینک الزامی است')
    .refine((value) => value.startsWith('/') || /^https?:\/\//i.test(value), {
      message: 'لینک باید با / شروع شود یا آدرس کامل باشد',
    }),
  placement: z.enum(slidePlacements),
  ratio: z.enum(slideRatios),
  fit: z.enum(slideFits),
  enabled: z.boolean(),
  priority: z.number().int().min(0).max(999),
});

type SlideFormValues = z.infer<typeof slideFormSchema>;

const fetcher = async (url: string): Promise<SlideResponse> => {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
  if (!response.ok) {
    const message = (await response.text().catch(() => '')) || response.statusText;
    throw new Error(message || 'خطا در دریافت اسلایدها');
  }
  return response.json();
};

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '—';
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function renderPreview(mediaId?: string, kind: 'desktop' | 'mobile' = 'desktop', fluid = false, ratio?: SlideListItem['ratio']) {
  if (!mediaId) {
    return <Typography variant="caption" color="text.secondary">—</Typography>;
  }

  return (
    <Box
      sx={{
        width: fluid ? '100%' : 120,
        aspectRatio: ratio ? ratio.replace(':', ' / ') : kind === 'desktop' ? '16 / 6' : '16 / 9',
        borderRadius: 1.5,
        overflow: 'hidden',
        bgcolor: '#F6F7F1',
        border: 1,
        borderColor: 'divider',
      }}
    >
      <Box
        component="img"
        src={`/api/media/${mediaId}?type=original`}
        alt={kind === 'desktop' ? 'پیش‌نمایش بنر دسکتاپ' : 'پیش‌نمایش بنر موبایل'}
        loading="lazy"
        sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
    </Box>
  );
}

export default function SlideAdminView() {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { data, error, isLoading, mutate } = useSWR('/api/slides?manage=1', fetcher);

  const methods = useForm<SlideFormValues>({
    resolver: zodResolver(slideFormSchema),
    defaultValues: { mediaDesktopId: '', mediaMobileId: '', href: '', placement: 'hero',
      ratio: '16:6', fit: 'contain', enabled: true, priority: 0 },
  });

  const {
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { isSubmitting },
  } = methods;
  const placement = watch('placement');
  const ratio = watch('ratio');
  const fit = watch('fit');
  const previewId = watch('mediaDesktopId');
  const previousPlacement = useRef(placement);
  useEffect(() => {
    if (previousPlacement.current === placement) return;
    previousPlacement.current = placement;
    setValue('ratio', placement === 'hero' ? '16:6' : '2:3', { shouldDirty: true });
  }, [placement, setValue]);

  const slides = useMemo<SlideListItem[]>(() => data?.data ?? [], [data?.data]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const mobileId = values.mediaMobileId?.trim();
    const payload = {
      ...values,
      mediaDesktopId: values.mediaDesktopId.trim(),
      href: values.href.trim(),
      mediaMobileId: mobileId || undefined,
    };

    try {
      const response = await fetch(editingId ? `/api/slides/${editingId}` : '/api/slides', {
        method: editingId ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const message = (await response.text().catch(() => '')) || response.statusText;
        throw new Error(message || 'ثبت اسلاید با خطا مواجه شد');
      }

      toast.success(editingId ? 'اسلاید ویرایش شد.' : 'اسلاید ثبت شد.');
      setEditingId(null);
      previousPlacement.current = 'hero';
      reset({ mediaDesktopId: '', mediaMobileId: '', href: '', placement: 'hero',
        ratio: '16:6', fit: 'contain', enabled: true, priority: 0 });
      mutate();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ثبت اسلاید با خطا مواجه شد';
      setFormError(message);
      toast.error(message);
    }
  });

  if (isLoading) {
    return <Splash />;
  }

  const handleEdit = (slide: SlideListItem) => {
    setEditingId(slide.id);
    setFormError(null);
    previousPlacement.current = slide.placement ?? 'hero';
    reset({ mediaDesktopId: slide.mediaDesktopId || slide.mediaId || '',
      mediaMobileId: slide.mediaMobileId || '', href: slide.href,
      placement: slide.placement ?? 'hero', ratio: slide.ratio ?? '16:6',
      fit: slide.fit ?? 'contain', enabled: slide.enabled !== false, priority: slide.priority ?? 0 });
    document.getElementById('slide-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    previousPlacement.current = 'hero';
    reset({ mediaDesktopId: '', mediaMobileId: '', href: '', placement: 'hero',
      ratio: '16:6', fit: 'contain', enabled: true, priority: 0 });
  };

  if (error) {
    const message = error instanceof Error ? error.message : 'خطا در دریافت اسلایدها';
    return <Alert severity="error">{message}</Alert>;
  }

  const handleDelete = async (id: string) => {
    const confirmed = window.confirm('آیا از حذف این اسلاید مطمئن هستید؟');
    if (!confirmed) return;

    setDeletingId(id);
    setFormError(null);
    try {
      const response = await fetch(`/api/slides/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!response.ok) {
        const message = (await response.text().catch(() => '')) || response.statusText;
        throw new Error(message || 'حذف اسلاید با خطا مواجه شد');
      }

      toast.success('اسلاید حذف شد.');
      mutate();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حذف اسلاید با خطا مواجه شد';
      setFormError(message);
      toast.error(message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Stack spacing={3} sx={{ py: 4 }}>
      <Typography variant="h4">اسلایدها</Typography>

      {formError && <Alert severity="error">{formError}</Alert>}

      <Form methods={methods} onSubmit={onSubmit}>
        <Card id="slide-form" sx={{ scrollMarginTop: 100 }}>
          <CardHeader title={editingId ? 'ویرایش اسلاید' : 'اسلاید جدید'} subheader="جایگاه، نسبت و تصویر هر بنر را تعیین کنید. تصویر موبایل اختیاری است." />
          <CardContent>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field.Select name="placement" label="جایگاه بنر">
                  <MenuItem value="hero">اسلاید اصلی</MenuItem>
                  <MenuItem value="right">بنر عمودی سمت راست</MenuItem>
                  <MenuItem value="left">بنر عمودی سمت چپ</MenuItem>
                </Field.Select>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field.Select name="ratio" label="نسبت تصویر">
                  {slideRatios.map(ratio => <MenuItem key={ratio} value={ratio}>{ratio}</MenuItem>)}
                </Field.Select>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field.Select name="fit" label="نحوه نمایش">
                  <MenuItem value="contain">نمایش کامل تصویر</MenuItem>
                  <MenuItem value="cover">پوشش کامل کادر با برش احتمالی</MenuItem>
                </Field.Select>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field.Text name="priority" type="number" label="اولویت نمایش" helperText="عدد کمتر زودتر نمایش داده می‌شود."
                  parse={value => value === '' ? 0 : Number(value)} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field.Switch name="enabled" label="بنر فعال باشد" />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Box sx={{ mx: 'auto', width: '100%', maxWidth: placement === 'hero' ? 360 : 130,
                  aspectRatio: ratio.replace(':', ' / '), bgcolor: 'action.hover', border: 1,
                  borderColor: 'divider', borderRadius: 2, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
                  {objectIdRegex.test(previewId || '')
                    ? <Box component="img" src={`/api/media/${previewId}?type=thumb`} alt="پیش‌نمایش بنر" sx={{ width: '100%', height: '100%', objectFit: fit }} />
                    : <Typography variant="caption" color="text.secondary">پیش‌نمایش کادر</Typography>}
                </Box>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Field.UploadImage
                  name="mediaDesktopId"
                  label="تصویر اصلی بنر *"
                  helperText="برای بنر عمودی نسبت ۲:۳ یا ۳:۴ پیشنهاد می‌شود."
                  scope="gallery"
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Field.UploadImage
                  name="mediaMobileId"
                  label="تصویر بنر موبایل (اختیاری)"
                  helperText="تصویر مناسب نسبت 16:9 - در صورت خالی بودن، بنر دسکتاپ استفاده می‌شود"
                  scope="gallery"
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field.Text name="href" label="لینک مقصد *" fullWidth helperText="مثال: /store یا https://example.com" />
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        <Stack direction="row" justifyContent="flex-end" alignItems="center" spacing={2} sx={{ mt: 2 }}>
          {isSubmitting && <CircularProgress size={24} />}
          {editingId && <Button onClick={cancelEdit}>انصراف از ویرایش</Button>}
          <Button type="submit" variant="contained" disabled={isSubmitting}>
            {editingId ? 'ذخیره تغییرات' : 'ذخیره اسلاید'}
          </Button>
        </Stack>
      </Form>

      <Card>
        <CardHeader title="لیست اسلایدها" />
        <CardContent>
          {slides.length === 0 ? (
            <Typography color="text.secondary">هنوز اسلایدی ثبت نشده است.</Typography>
          ) : (
            <>
              <Box sx={{ display: { xs: 'block', md: 'none' } }}>
                <Stack spacing={1.5}>
                  {slides.map((slide, index) => {
                    const desktopPreview = slide.mediaDesktopId || slide.mediaId;
                    const mobilePreview = slide.mediaMobileId || slide.mediaDesktopId || slide.mediaId;

                    return (
                      <Card key={slide.id} variant="outlined" sx={{ borderRadius: 2.5, minWidth: 0 }}>
                        <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                            <Typography fontWeight={800}>اسلاید {index + 1}</Typography>
                            <IconButton aria-label="ویرایش اسلاید" onClick={() => handleEdit(slide)}><EditOutlinedIcon /></IconButton>
                            <IconButton
                              aria-label={`حذف اسلاید ${index + 1}`}
                              color="error"
                              onClick={() => handleDelete(slide.id)}
                              disabled={deletingId === slide.id}
                            >
                              <DeleteOutlineIcon />
                            </IconButton>
                          </Stack>

                          <Box
                            sx={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                              gap: 1,
                              mt: 0.5,
                            }}
                          >
                            <Stack spacing={0.5} sx={{ minWidth: 0 }}>
                              <Typography variant="caption" color="text.secondary">دسکتاپ</Typography>
                              {renderPreview(desktopPreview, 'desktop', true, slide.ratio)}
                            </Stack>
                            <Stack spacing={0.5} sx={{ minWidth: 0 }}>
                              <Typography variant="caption" color="text.secondary">موبایل</Typography>
                              {renderPreview(mobilePreview, 'mobile', true)}
                            </Stack>
                          </Box>

                          <Box sx={{ mt: 1.25, minWidth: 0 }}>
                            <Typography variant="caption" color="text.secondary">لینک مقصد</Typography>
                            <Typography
                              component="a"
                              href={slide.href}
                              target="_blank"
                              rel="noreferrer"
                              dir="ltr"
                              sx={{ display: 'block', mt: 0.25, overflowWrap: 'anywhere', textAlign: 'left' }}
                            >
                              {slide.href}
                            </Typography>
                          </Box>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                            {placementLabel(slide.placement)} · {slide.enabled === false ? 'غیرفعال' : 'فعال'} · {formatDate(slide.createdAt)}
                          </Typography>
                        </CardContent>
                      </Card>
                    );
                  })}
                </Stack>
              </Box>

              <TableContainer sx={{ display: { xs: 'none', md: 'block' }, overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 620 }}>
              <TableHead>
                <TableRow>
                  <TableCell>دسکتاپ</TableCell>
                  <TableCell>موبایل</TableCell>
                  <TableCell>لینک</TableCell>
                  <TableCell align="right">تاریخ ثبت</TableCell>
                  <TableCell align="right">عملیات</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {slides.map((slide) => {
                  const desktopPreview = slide.mediaDesktopId || slide.mediaId;
                  const mobilePreview = slide.mediaMobileId || slide.mediaDesktopId || slide.mediaId;

                  return (
                    <TableRow key={slide.id}>
                      <TableCell>{renderPreview(desktopPreview, 'desktop', false, slide.ratio)}</TableCell>
                      <TableCell>{renderPreview(mobilePreview, 'mobile')}</TableCell>
                      <TableCell>
                        <Box component="a" href={slide.href} target="_blank" rel="noreferrer" sx={{ overflowWrap: 'anywhere' }}>
                          {slide.href}
                        </Box>
                      </TableCell>
                      <TableCell align="right">{formatDate(slide.createdAt)}</TableCell>
                      <TableCell align="right">
                        <Typography variant="caption">{placementLabel(slide.placement)} · {slide.enabled === false ? 'غیرفعال' : 'فعال'}</Typography>
                        <IconButton aria-label="ویرایش اسلاید" onClick={() => handleEdit(slide)}><EditOutlinedIcon /></IconButton>
                        <IconButton
                          aria-label="حذف"
                          color="error"
                          onClick={() => handleDelete(slide.id)}
                          disabled={deletingId === slide.id}
                        >
                          <DeleteOutlineIcon />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
