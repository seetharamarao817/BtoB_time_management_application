import { createContext, useContext, ReactNode, useState, useEffect } from 'react';
import { useApi } from '@/lib/api';

interface OrgSettings {
  id: string;
  grace_period_days: number;
  target_hours_per_day: number;
  default_week_start: 'monday' | 'sunday';
  lock_enabled: boolean;
  auto_lock: boolean;
  
  timesheet_columns_json?: string;
  timesheet_header_note?: string;
  timesheet_footer_note?: string;
  
  org_name?: string;
  org_address_line1?: string;
  org_address_line2?: string;
  org_city?: string;
  org_state?: string;
  org_postal_code?: string;
  org_country?: string;
  org_tax_id?: string;
  org_email?: string;
  org_phone?: string;
  org_website?: string;
  org_logo_url?: string;
}

interface SettingsContextType {
  settings: OrgSettings | null;
  isLoading: boolean;
  updateSettings: (newSettings: Partial<OrgSettings>) => Promise<void>;
  fetchSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<OrgSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const api = useApi();

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      setSettings(res.data);
    } catch (error) {
      console.error('Failed to fetch org settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const updateSettings = async (newSettings: Partial<OrgSettings>) => {
    try {
      const res = await api.patch('/settings', newSettings);
      setSettings(res.data);
    } catch (error) {
      console.error('Failed to update org settings:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, isLoading, updateSettings, fetchSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
