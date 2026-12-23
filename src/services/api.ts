import { User, PurchaseRequest, AppVersionRelease, VersionReviewer, InvoiceAttachment, ApproverAbsenceConfig, ProjectItem } from '../types';

const API_BASE = '/api';

export const api = {
  // Verificação de saúde e conexão com PostgreSQL
  async checkHealth(): Promise<{ status: string; database: 'connected' | 'disconnected' }> {
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (!res.ok) return { status: 'error', database: 'disconnected' };
      return await res.json();
    } catch {
      return { status: 'offline', database: 'disconnected' };
    }
  },

  // Usuários
  async getUsers(): Promise<User[] | null> {
    try {
      const res = await fetch(`${API_BASE}/users`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveUser(user: User): Promise<User | null> {
    try {
      const res = await fetch(`${API_BASE}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(user),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async deleteUser(userId: string, email?: string): Promise<boolean> {
    try {
      const query = email ? `?email=${encodeURIComponent(email)}` : '';
      const res = await fetch(`${API_BASE}/users/${encodeURIComponent(userId)}${query}`, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  async updateUserPassword(userId: string, newPassword: string, currentPassword?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/users/${userId}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { success: false, error: data?.error || 'Erro ao atualizar senha no servidor.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Falha na comunicação com o servidor.' };
    }
  },

  // Solicitações de Compra
  async getRequests(): Promise<PurchaseRequest[] | null> {
    try {
      const res = await fetch(`${API_BASE}/requests`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async createRequest(request: PurchaseRequest): Promise<PurchaseRequest | null> {
    try {
      const res = await fetch(`${API_BASE}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateRequest(request: PurchaseRequest): Promise<PurchaseRequest | null> {
    try {
      const res = await fetch(`${API_BASE}/requests/${request.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateRequestWithStatus(
    request: PurchaseRequest
  ): Promise<{ ok: boolean; data?: PurchaseRequest; error?: string; networkError?: boolean }> {
    try {
      const res = await fetch(`${API_BASE}/requests/${request.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!res.ok) {
        let errMsg = `Erro HTTP ${res.status} ao salvar no servidor.`;
        try {
          const errJson = await res.json();
          if (errJson?.error) errMsg = errJson.error;
        } catch {}
        return { ok: false, error: errMsg };
      }
      const data = await res.json();
      return { ok: true, data };
    } catch (err: any) {
      return {
        ok: false,
        networkError: true,
        error: err?.message || 'Falha de comunicação com o servidor.',
      };
    }
  },

  async deleteRequest(requestId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/requests/${requestId}`, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  async clearAllRequests(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/requests`, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Upload de Notas Fiscais no MinIO
  async uploadInvoices(requestId: string, files: File[], uploadedBy: string): Promise<InvoiceAttachment[]> {
    try {
      const formData = new FormData();
      formData.append('uploadedBy', uploadedBy);
      files.forEach(f => formData.append('files', f));

      const res = await fetch(`${API_BASE}/requests/${requestId}/invoices`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        throw new Error('Falha ao enviar arquivo(s) para o MinIO');
      }
      const data = await res.json();
      return data.invoices || [];
    } catch (err) {
      console.warn('[API] Upload para MinIO via servidor falhou, gerando anexo local de contingência:', err);
      // Fallback local se o servidor estiver offline
      return files.map(file => ({
        id: `inv-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        name: file.name,
        url: URL.createObjectURL(file),
        size: file.size,
        contentType: file.type || 'application/octet-stream',
        uploadedAt: new Date().toISOString(),
        uploadedBy,
      }));
    }
  },

  async deleteInvoice(requestId: string, invoiceId: string, key?: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/requests/${requestId}/invoices/${invoiceId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Versões e Revisores
  async getVersions(): Promise<AppVersionRelease[] | null> {
    try {
      const res = await fetch(`${API_BASE}/versions`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveVersion(version: AppVersionRelease): Promise<AppVersionRelease | null> {
    try {
      const res = await fetch(`${API_BASE}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(version),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getReviewers(): Promise<VersionReviewer[] | null> {
    try {
      const res = await fetch(`${API_BASE}/versions/reviewers`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  // Configuração de Ausência Automática dos Aprovadores (DEV)
  async getApproverSettings(): Promise<ApproverAbsenceConfig | null> {
    try {
      const res = await fetch(`${API_BASE}/approver-settings`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async saveApproverSettings(settings: ApproverAbsenceConfig): Promise<ApproverAbsenceConfig | null> {
    try {
      const res = await fetch(`${API_BASE}/approver-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  // Projetos / Operações Destino (DEV)
  async getProjects(): Promise<ProjectItem[] | null> {
    try {
      const res = await fetch(`${API_BASE}/projects`);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async createProject(project: Partial<ProjectItem>): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao criar projeto/operação.' };
      }
      return { ok: true, project: data };
    } catch {
      return { ok: false };
    }
  },

  async updateProject(id: string, updates: Partial<ProjectItem>): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/projects/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao atualizar projeto/operação.' };
      }
      return { ok: true, project: data };
    } catch {
      return { ok: false };
    }
  },

  async deleteProject(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/projects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Erro ao excluir projeto/operação.' };
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
};
