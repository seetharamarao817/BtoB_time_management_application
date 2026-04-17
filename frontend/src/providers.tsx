import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Auth0Provider, AppState } from '@auth0/auth0-react';
import { ReactNode } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { UserProvider } from './contexts/UserContext';
import { SettingsProvider } from './contexts/SettingsContext';
import { ThemeProvider } from './components/theme-provider';
import { TimerProvider } from './contexts/TimerContext';
const queryClient = new QueryClient();

interface AppProvidersProps {
  children: ReactNode;
}

// Internal component to use the navigate hook
function Auth0ProviderWithNavigate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  const domain = import.meta.env.VITE_AUTH0_DOMAIN;
  const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID;
  const audience = import.meta.env.VITE_AUTH0_AUDIENCE;

  const onRedirectCallback = (appState?: AppState) => {
    // This clears the ?code=... from the URL and moves the user to the dashboard
    navigate(appState?.returnTo || window.location.pathname);
  };

  return (
    <Auth0Provider
      domain={domain}
      clientId={clientId}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: audience,
        scope: "openid profile email"
      }}
      onRedirectCallback={onRedirectCallback}
      cacheLocation="localstorage"
      useRefreshTokens={true}
    >
      {children}
    </Auth0Provider>
  );
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <BrowserRouter>
      <Auth0ProviderWithNavigate>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
            <UserProvider>
              <SettingsProvider>
                <TimerProvider>
                  {children}
                </TimerProvider>
              </SettingsProvider>
            </UserProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </Auth0ProviderWithNavigate>
    </BrowserRouter>
  );
}
