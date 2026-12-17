import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CatalogPiece, CategoryGroup } from '../models';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly categoryGroups = signal<CategoryGroup[]>([]);
  readonly groups = this.categoryGroups.asReadonly();
  private readonly adminUrl = `${environment.apiUrl}/api/admin/categories`;
  private pendingLoad?: Promise<CategoryGroup[]>;

  constructor(private http: HttpClient) {}

  getCategories(): Promise<CategoryGroup[]> {
    return this.pendingLoad ??= firstValueFrom(
      this.http.get<CategoryGroup[]>(`${environment.apiUrl}/api/categories`)
    ).then(categories => {
      const groups = categories ?? [];
      this.categoryGroups.set(groups);
      return groups;
    }).finally(() => this.pendingLoad = undefined);
  }

  typeLabel(type: string): string | undefined {
    return this.groups().find(group => group.type === type)?.label;
  }

  subcategoryLabel(type: string, key: string): string | undefined {
    return this.groups().find(group => group.type === type)
      ?.subcategories.find(subcategory => subcategory.key === key)?.label;
  }

  saveType(label: string, type?: string): Promise<void> {
    const body = { label };
    return firstValueFrom(type
      ? this.http.put<void>(this.typeUrl(type), body)
      : this.http.post<void>(`${this.adminUrl}/types`, body));
  }

  deleteType(type: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.typeUrl(type)));
  }

  saveSubcategory(type: string, label: string, key?: string): Promise<void> {
    const url = `${this.typeUrl(type)}/subcategories`;
    const body = { label };
    return firstValueFrom(key
      ? this.http.put<void>(url, body, { params: { key } })
      : this.http.post<void>(url, body));
  }

  deleteSubcategory(type: string, key: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.typeUrl(type)}/subcategories`, { params: { key } }));
  }

  getUnclassifiedPieces(): Promise<CatalogPiece[]> {
    return firstValueFrom(this.http.get<CatalogPiece[]>(`${this.adminUrl}/pieces/unclassified`));
  }

  getAffectedPieces(type: string, subcategory?: string): Promise<CatalogPiece[]> {
    const params = subcategory === undefined ? undefined : { subcategory };
    return firstValueFrom(this.http.get<CatalogPiece[]>(`${this.typeUrl(type)}/pieces`, { params }));
  }

  assignPiece(id: string, classification: { type: string; subcategory: string; detail: string }): Promise<void> {
    return firstValueFrom(
      this.http.patch<void>(`${this.adminUrl}/pieces/${encodeURIComponent(id)}/classification`, classification)
    );
  }

  private typeUrl(type: string): string {
    return `${this.adminUrl}/types/${encodeURIComponent(type)}`;
  }
}
