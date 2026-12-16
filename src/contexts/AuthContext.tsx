import React, { createContext, useContext, useState, useEffect } from 'react';
import { MemberAccount, Contact, MemberPermissions, PortalSettings } from '../types';
import { apiFetch } from '../lib/api';
import { clearTourPromptSessionFlags } from '../tour/TourProvider';
import { setTourDemoState } from '../tour/demoInterceptor';

const DEFAULT_FLAGS: PortalSettings = {
  featureMyDawahTrack: true,
  featureCareRadar: true,
  featureCareScreenTimeSignal: false,
  careNoContactSoonDays: 7,
  careNoContactUrgentDays: 14,
  careStalledStageDays: 30,
  featureMemberAddPeople: true,
  maxPeoplePerMember: 50,
  requireApprovalForMemberAdded: false,
  requireMonitoringForSupervisor: false,
  featureIslamicQa: true,
  islamicQaQuickDailyLimit: 30,
  islamicQaDeepDailyLimit: 3,
  islamicQaRetentionDays: 90,
  islamicQaSearchMonthlyLimit: 4000,
};

interface AuthContextType {
  user: MemberAccount | null;
  token: string | null;
  loading: boolean;
  isAdmin: boolean;
  isResponsible: boolean;
  isCoordinator: boolean;
  hasPermission: (key: keyof MemberPermissions) => boolean;
  featureFlags: PortalSettings;
  refreshFeatureFlags: () => Promise<void>;
  login: (usernameOrPhone: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (name: string, phone: string, area: string, password: string, username?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  updatePrivacy: (settings: Partial<MemberAccount>) => Promise<boolean>;
  updateProfile: (data: Partial<Contact>) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MemberAccount | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('kotbari_auth_token'));
  const [loading, setLoading] = useState<boolean>(true);
  const [featureFlags, setFeatureFlags] = useState<PortalSettings>(DEFAULT_FLAGS);

  const refreshFeatureFlags = async () => {
    const savedToken = localStorage.getItem('kotbari_auth_token');
    if (!savedToken) return;
    try {
      const res = await apiFetch('/api/portal/settings');
      if (res.ok) {
        const data = await res.json();
        setFeatureFlags({ ...DEFAULT_FLAGS, ...data });
      }
    } catch {
      // ignore
    }
  };

  const refreshUser = async () => {
    const savedToken = localStorage.getItem('kotbari_auth_token');
    if (!savedToken) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await apiFetch('/api/auth/me', {
        headers: {
          'Authorization': `Bearer ${savedToken}`
        }
      });

      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        setToken(savedToken);
        if (data.featureFlags) {
          setFeatureFlags({ ...DEFAULT_FLAGS, ...data.featureFlags });
        }
        document.cookie = `kotbari_token=${savedToken}; path=/; SameSite=Lax; max-age=2592000`;
      } else if (res.status === 401 || res.status === 403) {
        localStorage.removeItem('kotbari_auth_token');
        document.cookie = 'kotbari_token=; path=/; max-age=0';
        setUser(null);
        setToken(null);
      }
    } catch (err) {
      console.error('Failed to fetch current user', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (usernameOrPhone: string, password: string) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameOrPhone, password })
      });

      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'লগইন ব্যর্থ হয়েছে।' };
      }

      localStorage.setItem('kotbari_auth_token', data.token);
      document.cookie = `kotbari_token=${data.token}; path=/; SameSite=Lax; max-age=2592000`;
      setToken(data.token);
      setUser(data.user);
      refreshFeatureFlags();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: 'সার্ভারে সংযোগ করা সম্ভব হয়নি।' };
    }
  };

  const register = async (name: string, phone: string, area: string, password: string, username?: string) => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, area, password, username })
      });

      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'রেজিস্ট্রেশন ব্যর্থ হয়েছে।' };
      }

      localStorage.setItem('kotbari_auth_token', data.token);
      document.cookie = `kotbari_token=${data.token}; path=/; SameSite=Lax; max-age=2592000`;
      setToken(data.token);
      setUser(data.user);
      refreshFeatureFlags();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: 'সার্ভারে সংযোগ করা সম্ভব হয়নি।' };
    }
  };

  const logout = () => {
    clearTourPromptSessionFlags();
    setTourDemoState(false, false);
    localStorage.removeItem('kotbari_auth_token');
    document.cookie = 'kotbari_token=; path=/; max-age=0';
    setToken(null);
    setUser(null);
    setFeatureFlags(DEFAULT_FLAGS);
  };

  const updatePrivacy = async (settings: Partial<MemberAccount>) => {
    if (!token) return false;
    try {
      const res = await apiFetch('/api/auth/privacy', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(settings)
      });

      if (res.ok) {
        const updated = await res.json();
        setUser(prev => prev ? { ...prev, ...updated } : null);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to update privacy settings', err);
      return false;
    }
  };

  const updateProfile = async (contactData: Partial<Contact>) => {
    if (!token || !user?.contactId) return false;
    try {
      const res = await apiFetch(`/api/contacts/${user.contactId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(contactData)
      });

      if (res.ok) {
        const updatedContact = await res.json();
        setUser(prev => prev ? { ...prev, contact: updatedContact } : null);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Failed to update profile', err);
      return false;
    }
  };

  const isAdmin = user?.role === 'admin';
  const isResponsible = user?.role === 'responsible';
  const isCoordinator = isAdmin || isResponsible;
  const hasPermission = (key: keyof MemberPermissions) => {
    if (isAdmin) return true;
    if (!isResponsible) return false;
    return Boolean(user?.permissions?.[key]);
  };

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      isAdmin,
      isResponsible,
      isCoordinator,
      hasPermission,
      featureFlags,
      refreshFeatureFlags,
      login,
      register,
      logout,
      refreshUser,
      updatePrivacy,
      updateProfile
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
