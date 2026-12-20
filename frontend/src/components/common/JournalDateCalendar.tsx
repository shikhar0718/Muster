import { createContext, useContext, useMemo } from "react";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DateCalendar } from "@mui/x-date-pickers/DateCalendar";
import { PickerDay, type PickerDayProps } from "@mui/x-date-pickers/PickerDay";
import dayjs, { type Dayjs } from "dayjs";
import { formatActivitySummary } from "../../lib/date";
import type { ActivityDay, ThemeMode } from "../../types";

interface CalendarActivityContextValue {
  activeMap: Record<string, ActivityDay>;
  serverToday: string;
}

const CalendarActivityContext = createContext<CalendarActivityContextValue>({
  activeMap: {},
  serverToday: "",
});

function JournalPickerDay(props: PickerDayProps) {
  const { day, outsideCurrentMonth, selected, ...other } = props;
  const { activeMap, serverToday } = useContext(CalendarActivityContext);

  const iso = day.format("YYYY-MM-DD");
  const info = activeMap[iso];
  const isFuture = Boolean(serverToday && iso > serverToday);
  const isToday = iso === serverToday;
  const hasEntries = Boolean(info && !isFuture && !outsideCurrentMonth);

  const tooltipText = isFuture
    ? `${iso} (future date disabled)`
    : info
    ? `${formatActivitySummary(info)}: ${info.topic_names || ""}`
    : iso;

  return (
    <PickerDay
      {...other}
      day={day}
      outsideCurrentMonth={outsideCurrentMonth}
      selected={selected}
      today={isToday}
      title={tooltipText}
      sx={
        hasEntries
          ? (muiTheme) => ({
              position: "relative",
              "&::after": {
                content: '""',
                position: "absolute",
                bottom: "4px",
                left: "50%",
                transform: "translateX(-50%)",
                width: "5px",
                height: "5px",
                borderRadius: "9999px",
                backgroundColor: selected
                  ? "#ffffff"
                  : muiTheme.palette.mode === "dark"
                  ? "#76b3a4"
                  : "#2f6b5d",
              },
            })
          : undefined
      }
    />
  );
}

export interface JournalDateCalendarProps {
  value: string;
  serverToday: string;
  activeMap: Record<string, ActivityDay>;
  themeMode: ThemeMode;
  loading?: boolean;
  onSelectDate: (isoDate: string) => void;
  onMonthChange: (yyyyMm: string) => void;
  onFutureBlocked?: (attemptedIso: string) => void;
}

export default function JournalDateCalendar({
  value,
  serverToday,
  activeMap,
  themeMode,
  loading = false,
  onSelectDate,
  onMonthChange,
  onFutureBlocked,
}: JournalDateCalendarProps) {
  const isDark = themeMode === "dark";

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: themeMode,
          primary: {
            main: isDark ? "#498375" : "#2f6b5d",
            light: isDark ? "#6ea497" : "#4a8c7d",
            dark: "#245549",
            contrastText: "#ffffff",
          },
          background: {
            default: isDark ? "#0d0f0e" : "#faf8f3",
            paper: isDark ? "#161917" : "#ffffff",
          },
          text: {
            primary: isDark ? "#f3f1ec" : "#1c1917",
            secondary: isDark ? "#a29f96" : "#78716c",
          },
          action: {
            hover: isDark ? "rgba(110, 164, 151, 0.14)" : "rgba(47, 107, 93, 0.08)",
            selected: isDark ? "rgba(73, 131, 117, 0.24)" : "rgba(47, 107, 93, 0.14)",
          },
        },
        shape: { borderRadius: 12 },
        typography: { fontFamily: "inherit" },
      }),
    [themeMode, isDark]
  );

  const hasServerToday = Boolean(serverToday);
  const maxMonth = hasServerToday ? serverToday.slice(0, 7) : "";
  const maxYear = hasServerToday ? Number(serverToday.slice(0, 4)) : 0;
  const clampedValue =
    value && (!hasServerToday || value <= serverToday) ? value : serverToday || value;

  const selectedDay = useMemo<Dayjs | null>(
    () => (clampedValue ? dayjs(clampedValue) : null),
    [clampedValue]
  );
  const maxDay = useMemo<Dayjs | undefined>(
    () => (hasServerToday ? dayjs(serverToday) : undefined),
    [hasServerToday, serverToday]
  );
  const referenceDay = useMemo<Dayjs | undefined>(
    () => (hasServerToday ? dayjs(serverToday) : clampedValue ? dayjs(clampedValue) : undefined),
    [hasServerToday, serverToday, clampedValue]
  );

  const contextValue = useMemo<CalendarActivityContextValue>(
    () => ({ activeMap, serverToday }),
    [activeMap, serverToday]
  );

  return (
    <ThemeProvider theme={muiTheme}>
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <CalendarActivityContext.Provider value={contextValue}>
          <DateCalendar
            value={selectedDay}
            referenceDate={referenceDay}
            maxDate={maxDay}
            loading={loading}
            shouldDisableDate={(day) => Boolean(hasServerToday && day.format("YYYY-MM-DD") > serverToday)}
            shouldDisableMonth={(month) => Boolean(hasServerToday && month.format("YYYY-MM") > maxMonth)}
            shouldDisableYear={(year) => Boolean(hasServerToday && year.year() > maxYear)}
            onMonthChange={(newMonth) => onMonthChange(newMonth.format("YYYY-MM"))}
            onChange={(newValue) => {
              if (!newValue || !newValue.isValid()) return;
              const iso = newValue.format("YYYY-MM-DD");
              if (hasServerToday && iso > serverToday) {
                onFutureBlocked?.(iso);
                return;
              }
              onSelectDate(iso);
            }}
            slots={{ day: JournalPickerDay }}
            sx={{
              width: "100%",
              maxWidth: "100%",
              margin: 0,
              color: isDark ? "#f3f1ec" : "#1c1917",
              "& .MuiPickersCalendarHeader-root": { px: 0.5, mt: 0 },
              "& .MuiPickersCalendarHeader-label": {
                fontWeight: 700,
                fontSize: "0.875rem",
                color: isDark ? "#f3f1ec" : "#1c1917",
              },
              "& .MuiPickersCalendarHeader-switchViewButton, & .MuiPickersArrowSwitcher-button": {
                color: isDark ? "#b8b4aa" : "#57534e",
                "&:hover": {
                  backgroundColor: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(47, 107, 93, 0.08)",
                },
                "&.Mui-disabled": { color: isDark ? "#4a4f4b" : "#d6d3d1" },
              },
              "& .MuiDayCalendar-weekDayLabel": {
                fontWeight: 600,
                fontSize: "0.7rem",
                color: isDark ? "#96938a" : "#78716c",
              },
              "& .MuiPickerDay-root": {
                borderRadius: "10px",
                fontSize: "0.75rem",
                fontWeight: 500,
                color: isDark ? "#e4e1d8" : "#292524",
              },
              "& .MuiPickerDay-root.Mui-selected": {
                fontWeight: 700,
                backgroundColor: isDark ? "#367868" : "#2f6b5d",
                color: "#ffffff",
                "&:hover, &:focus": {
                  backgroundColor: isDark ? "#428c7b" : "#245549",
                },
              },
              "& .MuiPickerDay-root.MuiPickerDay-today:not(.Mui-selected)": {
                borderColor: isDark ? "#6ea497" : "#2f6b5d",
                color: isDark ? "#c5e0d9" : "#2f6b5d",
                fontWeight: 700,
              },
              "& .MuiPickerDay-root.Mui-disabled": {
                color: isDark ? "#4b4f4c" : "#a8a29e",
                opacity: isDark ? 0.55 : 0.4,
              },
              "& .MuiYearCalendar-button.Mui-selected, & .MuiMonthCalendar-button.Mui-selected": {
                backgroundColor: isDark ? "#367868" : "#2f6b5d",
                color: "#ffffff",
              },
            }}
          />
        </CalendarActivityContext.Provider>
      </LocalizationProvider>
    </ThemeProvider>
  );
}
