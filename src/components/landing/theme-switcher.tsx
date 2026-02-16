'use client'

import { cn } from '@/lib/utils'
import { Button } from '@/components/landing/ui/button'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useState, useEffect } from 'react'

export const ThemeSwitcher = () => {
    const { theme, setTheme } = useTheme()
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        setMounted(true)
    }, [])

    const selectedTheme = (theme ?? 'system') as 'system' | 'light' | 'dark'

    if (!mounted) {
        return (
            <div className="flex gap-1">
                <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Toggle theme">
                    <Monitor className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Toggle theme">
                    <Sun className="size-4" />
                </Button>
                <Button variant="ghost" size="icon" className="size-8 rounded-full" aria-label="Toggle theme">
                    <Moon className="size-4" />
                </Button>
            </div>
        )
    }

    return (
        <div className="flex gap-1">
            <Button
                size="icon"
                variant="ghost"
                aria-label="Switch to system theme"
                aria-pressed={selectedTheme === 'system'}
                className={cn('size-8 rounded-full', selectedTheme === 'system' && 'text-foreground bg-foreground/10')}
                onClick={() => setTheme('system')}>
                <Monitor className="size-4" />
            </Button>
            <Button
                size="icon"
                variant="ghost"
                aria-label="Switch to light theme"
                aria-pressed={selectedTheme === 'light'}
                className={cn('size-8 rounded-full', selectedTheme === 'light' && 'text-foreground bg-foreground/10')}
                onClick={() => setTheme('light')}>
                <Sun className="size-4" />
            </Button>
            <Button
                size="icon"
                variant="ghost"
                aria-label="Switch to dark theme"
                aria-pressed={selectedTheme === 'dark'}
                className={cn('size-8 rounded-full', selectedTheme === 'dark' && 'text-foreground bg-foreground/10')}
                onClick={() => setTheme('dark')}>
                <Moon className="size-4" />
            </Button>
        </div>
    )
}
