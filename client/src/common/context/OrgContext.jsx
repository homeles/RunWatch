import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import apiService from '../../api/apiService';

const OrgContext = createContext(null);
export const useOrg = () => useContext(OrgContext);

export function OrgProvider({ children }) {
  const [installs, setInstalls] = useState([]);
  const [known, setKnown] = useState([]);
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const repo = useMatch('/repository/:repoName');
  const history = useMatch('/workflow-history/:repoName/:workflowName');
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const reportRunOrg = useCallback((login) => setDetail({ pathname, login }), [pathname]);
  const deep = Boolean(repo || history || pathname.startsWith('/workflow/'));
  const org =
    (repo || history)?.params.repoName?.split('/')[0] ||
    (detail?.pathname === pathname && detail.login) ||
    params.get('org') ||
    '';
  useEffect(() => {
    let current = true;
    apiService
      .getOrganizations()
      .then(({ data }) => {
        if (current) setInstalls((data || []).map((x) => x.account?.login).filter(Boolean));
      })
      .catch(() => {
        /* Webhook-only deployments still have organizations on the board. */
      });
    return () => {
      current = false;
    };
  }, []);
  const organizations = useMemo(
    () => [...new Set([...installs, ...known, org].filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [installs, known, org]
  );
  function setOrg(login) {
    const next = new URLSearchParams(deep || pathname === '/settings' ? '' : params);
    next.delete('page');
    if (login) next.set('org', login);
    else next.delete('org');
    navigate({ pathname: deep || pathname === '/settings' ? '/' : pathname, search: next.toString() });
  }
  return (
    <OrgContext.Provider value={{ org, setOrg, organizations, setOrganizations: setKnown, reportRunOrg }}>
      {children}
    </OrgContext.Provider>
  );
}
