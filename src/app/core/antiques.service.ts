import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Antique, AntiqueStatus } from '../models';
import { environment } from '../../environments/environment';

const LOCAL_UPLOAD_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?=\/uploads\/)/i;

function resolveImages(antique: Antique): Antique {
  if (antique.images) {
    antique.images = antique.images.map(img => {
      const path = img.replace(LOCAL_UPLOAD_ORIGIN, '');
      return path.startsWith('http') || path.startsWith('data:') || path.startsWith('assets/') || path.startsWith('/assets/')
        ? path
        : `${environment.apiUrl}${path}`;
    });
  }
  return antique;
}

@Injectable({ providedIn: 'root' })
export class AntiquesService {
  constructor(private http: HttpClient) {}

  async getAll(search?: string, type?: string, subcategory?: string, detail?: string, condition?: string, status?: AntiqueStatus): Promise<Antique[]> {
    let params: any = {};
    if (search) params.search = search;
    if (type) params.type = type;
    if (subcategory) params.subcategory = subcategory;
    if (detail) params.detail = detail;
    if (condition) params.condition = condition;
    if (status) params.status = status;
    const res = await firstValueFrom(
      this.http.get<Antique[]>(`${environment.apiUrl}/api/antiques`, { params })
    );
    return (res ?? []).map(resolveImages);
  }

  async getByCatalog(catalogId: string): Promise<Antique[]> {
    const all = await this.getAll();
    return all.filter(a => a.catalog_id === catalogId);
  }

  async getById(id: string): Promise<Antique | null> {
    try {
      const res = await firstValueFrom(
        this.http.get<Antique>(`${environment.apiUrl}/api/antiques/${id}`)
      );
      return resolveImages(res);
    } catch {
      return null;
    }
  }

  async create(antique: Partial<Antique>): Promise<Antique> {
    const res = await firstValueFrom(
      this.http.post<Antique>(`${environment.apiUrl}/api/antiques`, antique)
    );
    return res;
  }

  async update(id: string, antique: Partial<Antique>): Promise<void> {
    await firstValueFrom(
      this.http.put(`${environment.apiUrl}/api/antiques/${id}`, antique)
    );
  }

  async setStatus(id: string, status: AntiqueStatus | null): Promise<Antique> {
    const res = await firstValueFrom(
      this.http.patch<Antique>(`${environment.apiUrl}/api/antiques/${id}/status`, { status })
    );
    return resolveImages(res);
  }

  async delete(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete(`${environment.apiUrl}/api/antiques/${id}`)
    );
  }

  getUploadedImagePath(image: string): string | null {
    try {
      const path = decodeURIComponent(new URL(image, document.baseURI).pathname);
      return path.startsWith('/uploads/') ? path : null;
    } catch {
      return null;
    }
  }

  async downloadImage(path: string): Promise<void> {
    const image = await firstValueFrom(
      this.http.get(`${environment.apiUrl}/api/upload/download`, {
        params: { path },
        responseType: 'blob'
      })
    );
    const objectUrl = URL.createObjectURL(image);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = path.substring(path.lastIndexOf('/') + 1);
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  async uploadImage(file: File): Promise<string> {
    const formData = new FormData();
    formData.append('file', file);
    const res: any = await firstValueFrom(
      this.http.post(`${environment.apiUrl}/api/upload`, formData)
    );
    return res.url.startsWith('http') ? res.url : `${environment.apiUrl}${res.url}`;
  }
}
