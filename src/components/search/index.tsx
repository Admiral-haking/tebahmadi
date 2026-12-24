"use client";

import { Box, Button, Fade, InputBase, InputProps, Stack, SxProps } from "@mui/material";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

type Props = InputProps & {
    boxSx?: SxProps;
    onSearchUrl?: string;
    alwaysShowSearch?: boolean;
    initialQuery?: string;
    preserveQueryParams?: boolean;
    onSearch?: (str: string) => any
    leadingIcon?: ReactNode;
    boxClassName?: string;

};

export default function SearchBox({ boxSx = {}, boxClassName, onSearchUrl: url, alwaysShowSearch, initialQuery, preserveQueryParams, onSearch, leadingIcon, ...props }: Props) {
    const [query, setQuery] = useState(initialQuery ?? "");
    const router = useRouter();

    useEffect(() => {
        setQuery(initialQuery ?? "");
    }, [initialQuery]);

    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const q = query;
        const [onSearchUrl, search] = url?.split("?") || []

        setQuery(preserveQueryParams ? q : "");

        if (onSearch) return onSearch(q)

        if (!onSearchUrl) {
            return;
        }
        let targetPath = onSearchUrl;
        let params = new URLSearchParams();
        if (preserveQueryParams) {
            params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
        }
        if (q && q.trim().length > 0) {
            params.set("q", q.trim());
        } else {
            params.delete("q");
        }

        search?.split("&").forEach(x => {
            const [k, v] = x.split("=")
            params.set(k, v)
        })
        const queryString = params.toString();
        if (queryString) {
            targetPath = `${onSearchUrl}?${queryString}`;
        }
        router.push(targetPath, { scroll: true });
    };


    return <Box
        className={boxClassName}
        sx={{
            position: 'relative',
            maxWidth: 400,
            width: '100%',
            minWidth: 0,
            ...boxSx
        }}
    >
            <form onSubmit={onSubmit} noValidate autoComplete="off" style={{ minWidth: 0 }}>

                <Stack
                    className={boxClassName ? `${boxClassName}__field` : undefined}
                    direction="row"
                    alignItems="center"
                    gap={2}
                    sx={{
                        p: .5,
                        overflow: 'hidden',
                        width: '100%',
                        minWidth: 0,
                        transition: 'border-color .16s ease, background-color .16s ease',
                        px: { xs: 1, sm: 2 },
                        gap: { xs: 0.75, sm: 2 },
                        borderRadius: '14px',
                        bgcolor: 'rgba(255,255,255,.92)',
                        border: '1px solid',
                        borderColor: 'divider',
                        color: 'primary.main',
                        '&:focus-within': { borderColor: 'primary.main', boxShadow: '0 0 0 3px rgba(42,90,68,.10)' },
                    }}
                >
                    {leadingIcon ?? <svg style={{ flexShrink: 0 }} xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24">
                        <path fill="currentColor" d="M20.313 11.157a9.157 9.157 0 1 1-18.313 0a9.157 9.157 0 0 1 18.313 0" opacity={0.5}></path>
                        <path fill="currentColor" d="m17.1 18.122l3.666 3.666a.723.723 0 0 0 1.023-1.022L18.122 17.1a9 9 0 0 1-1.022 1.022"></path>
                    </svg>}
                    <>
                            <InputBase
                                {...props}
                                placeholder="جستجوی محصول..."
                                inputProps={{ "aria-label": "جستجوی محصول" }}
                                sx={{
                                    p: 1,
                                    minWidth: 0,
                                }}
                                fullWidth
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                            />

                            <Fade in={!!alwaysShowSearch || !!query}>
                                <Button size="small" type="submit" sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                                    جستجو
                                </Button>
                            </Fade>
                    </>
                </Stack>
            </form>
    </Box>
}
