import { Moon, Sun } from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "@/components/theme-provider"

export function ThemeToggle() {
  const { setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex h-9 w-9 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 border border-slate-200 dark:border-zinc-800 bg-transparent shadow-sm hover:bg-slate-100 dark:hover:bg-zinc-800">
        <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
        <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        <span className="sr-only">Toggle theme</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="z-[100] bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border border-slate-200/50 dark:border-zinc-800/50 shadow-2xl rounded-2xl p-2 min-w-[8rem] animate-in slide-in-from-top-2">
        <DropdownMenuItem onClick={() => setTheme("light")} className="rounded-xl focus:bg-indigo-50/50 focus:text-indigo-600 dark:focus:bg-indigo-500/10 dark:focus:text-indigo-400 transition-colors font-medium cursor-pointer">
          Light
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")} className="rounded-xl mt-1 focus:bg-indigo-50/50 focus:text-indigo-600 dark:focus:bg-indigo-500/10 dark:focus:text-indigo-400 transition-colors font-medium cursor-pointer">
          Dark
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")} className="rounded-xl mt-1 focus:bg-indigo-50/50 focus:text-indigo-600 dark:focus:bg-indigo-500/10 dark:focus:text-indigo-400 transition-colors font-medium cursor-pointer">
          System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
