import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CategoryService } from '../../core/category.service';
import { CatalogPiece, CategoryGroup, CategorySubcategory } from '../../models';

type CatalogTarget = { type: CategoryGroup; subcategory?: CategorySubcategory };
type CatalogDeletion = CatalogTarget & { kind: 'delete'; returnToType?: boolean };
type CatalogEdit =
  | { kind: 'create'; parent?: CategoryGroup }
  | (CatalogTarget & { kind: 'rename' })
  | CatalogDeletion
  | { kind: 'assign'; piece: CatalogPiece };

@Component({
  selector: 'app-manage-categories',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <div class="content">
        <h1>Gestionar catálogo</h1>
        @if (message() && !edit()) {
          <p class="status" role="status">{{ message() }}</p>
        }
        @if (loading()) {
          <p role="status">Cargando catálogo…</p>
        } @else if (loadError()) {
          <p class="error" role="alert">{{ loadError() }}</p>
          <button type="button" class="button" (click)="load()">Reintentar</button>
        } @else {
          <section class="panel unclassified" aria-labelledby="unclassified-heading">
            <div class="panel-header">
              <h2 id="unclassified-heading">Piezas sin categoría</h2>
              @if (unclassified().length) {
                <span class="piece-count">{{ unclassified().length }} pendientes</span>
              }
            </div>
            <ul class="piece-list">
              @for (piece of unclassified(); track piece.id) {
                <li>
                  <div class="piece-information">
                    <a [routerLink]="['/pieza', piece.id]">{{ piece.name }}</a>
                    <span>Lote n.º {{ piece.lot_number }} · {{ pieceTypeLabel(piece) }}</span>
                  </div>
                  <button type="button" class="button primary"
                    [attr.aria-label]="'Reasignar ' + piece.name"
                    (click)="open(editor, { kind: 'assign', piece })">Reasignar</button>
                </li>
              } @empty {
                <li class="empty">Todas las piezas tienen categoría.</li>
              }
            </ul>
          </section>
          <div class="catalog">
            <section class="panel" aria-labelledby="types-heading">
              <div class="panel-header">
                <h2 id="types-heading">Tipos de pieza</h2>
                <button type="button" class="button primary" (click)="open(editor, { kind: 'create' })">Nuevo tipo</button>
              </div>
              <ul class="types">
                @for (type of groups(); track type.type) {
                  <li>
                    <button type="button" class="type-option" [class.selected]="selected()?.type === type.type"
                      [attr.aria-pressed]="selected()?.type === type.type" (click)="selectedKey.set(type.type)">
                      <span>{{ type.label }}</span>
                      <span class="type-count">
                        {{ type.subcategories.length }} {{ type.subcategories.length === 1 ? 'subcategoría' : 'subcategorías' }}
                      </span>
                    </button>
                  </li>
                } @empty {
                  <li class="empty">Todavía no hay tipos de pieza.</li>
                }
              </ul>
            </section>

            @if (selected(); as type) {
              <section class="panel" aria-labelledby="subcategories-heading">
                <div class="panel-header">
                  <h2 id="subcategories-heading">{{ type.label }}</h2>
                  <div class="actions">
                    <button type="button" class="button" (click)="open(editor, { kind: 'rename', type })">Renombrar tipo</button>
                    <button type="button" class="button danger" (click)="open(editor, { kind: 'delete', type })">Eliminar tipo</button>
                  </div>
                </div>
                <div class="panel-header subheading">
                  <h3>Subcategorías</h3>
                  <button type="button" class="button primary" (click)="open(editor, { kind: 'create', parent: type })">Nueva subcategoría</button>
                </div>
                <ul class="subcategories">
                  @for (subcategory of type.subcategories; track subcategory.key) {
                    <li>
                      <span>{{ subcategory.label }}</span>
                      <div class="actions">
                        <button type="button" class="button" [attr.aria-label]="'Renombrar ' + subcategory.label"
                          (click)="open(editor, { kind: 'rename', type, subcategory })">Renombrar</button>
                        <button type="button" class="button danger" [attr.aria-label]="'Eliminar ' + subcategory.label"
                          (click)="open(editor, { kind: 'delete', type, subcategory })">Eliminar</button>
                      </div>
                    </li>
                  } @empty {
                    <li class="empty">Este tipo no tiene subcategorías.</li>
                  }
                </ul>
              </section>
            }
          </div>
        }
      </div>
    </div>

    <dialog #editor aria-labelledby="editor-heading" (cancel)="onCancel($event)" (close)="edit.set(null)">
      @if (edit(); as action) {
        <form (ngSubmit)="save(editor, action)">
          <h2 id="editor-heading" tabindex="-1">{{ editTitle(action) }}</h2>
          @if (message()) {
            <p class="status dialog-status" role="status">{{ message() }}</p>
          }
          @if (action.kind === 'delete') {
            @if (typeHasSubcategories(action)) {
              <p>Para eliminar este tipo, borra primero sus subcategorías una a una.</p>
              <ul class="affected-list subcategory-actions" aria-label="Subcategorías del tipo">
                @for (subcategory of action.type.subcategories; track subcategory.key) {
                  <li>
                    <div>{{ subcategory.label }}</div>
                    <button type="button" class="button danger" [disabled]="saving()"
                      [attr.aria-label]="'Eliminar ' + subcategory.label"
                      (click)="open(editor, { kind: 'delete', type: action.type, subcategory, returnToType: true })">
                      Eliminar
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p>¿Quieres eliminar <strong>{{ action.subcategory?.label ?? action.type.label }}</strong>?</p>
              @if (impactError()) {
                <p class="error" role="alert">{{ impactError() }}</p>
                <button type="button" class="button" (click)="loadImpact(action)">Reintentar</button>
              } @else if (affected(); as affectedPieces) {
                @if (affectedPieces.length) {
                  <p>
                    {{ action.subcategory
                      ? 'Estas piezas quedarán en «Sin categoría» y podrás reasignarlas:'
                      : 'Estas piezas perderán el tipo y seguirán en «Sin categoría»:' }}
                  </p>
                  <ul class="affected-list" aria-label="Piezas afectadas">
                    @for (piece of affectedPieces; track piece.id) {
                      <li><span>Lote n.º {{ piece.lot_number }}</span> {{ piece.name }}</li>
                    }
                  </ul>
                } @else {
                  <p class="empty">No hay piezas asociadas.</p>
                }
                @if (action.subcategory && action.subcategory.details.length) {
                  <p class="empty">También se eliminarán los detalles de esta subcategoría.</p>
                }
              } @else {
                <p role="status">Comprobando las piezas asociadas…</p>
              }
            }
          } @else if (action.kind === 'assign') {
            <p><strong>{{ action.piece.name }}</strong> · Lote n.º {{ action.piece.lot_number }}</p>
            @if (destinationTypes().length) {
              <label for="assign-type">Tipo</label>
              <select id="assign-type" name="type" [ngModel]="assignmentType()" (ngModelChange)="selectAssignmentType($event)" required>
                <option value="">Selecciona un tipo</option>
                @for (type of destinationTypes(); track type.type) {
                  <option [value]="type.type">{{ type.label }}</option>
                }
              </select>
              <label for="assign-subcategory">Subcategoría</label>
              <select id="assign-subcategory" name="subcategory" [ngModel]="assignmentSubcategory()"
                (ngModelChange)="selectAssignmentSubcategory($event)" [disabled]="!assignmentType()" required>
                <option value="">Selecciona una subcategoría</option>
                @for (subcategory of destinationSubcategories(); track subcategory.key) {
                  <option [value]="subcategory.key">{{ subcategory.label }}</option>
                }
              </select>
              @if (destinationDetails().length) {
                <label for="assign-detail">Detalle</label>
                <select id="assign-detail" name="detail" [(ngModel)]="assignmentDetail" required>
                  <option value="">Selecciona un detalle</option>
                  @for (detail of destinationDetails(); track detail.key) {
                    <option [value]="detail.key">{{ detail.label }}</option>
                  }
                </select>
              }
            } @else {
              <p>Crea una subcategoría para poder reasignar esta pieza.</p>
            }
          } @else {
            <label for="catalog-name">Nombre</label>
            <input id="catalog-name" name="label" [(ngModel)]="name" required maxlength="200" autofocus />
          }
          @if (editError()) {
            <p class="error" role="alert">{{ editError() }}</p>
          }
          <div class="actions dialog-actions">
            @if (action.kind === 'delete' && typeHasSubcategories(action)) {
              <button type="button" class="button" (click)="editor.close()">Cerrar</button>
            } @else {
              @if (action.kind === 'delete' && action.returnToType) {
                <button type="button" class="button" [disabled]="saving()"
                  (click)="open(editor, { kind: 'delete', type: action.type })">Volver a la lista</button>
              } @else {
                <button type="button" class="button" [disabled]="saving()" (click)="editor.close()">Cancelar</button>
              }
              <button type="submit" class="button" [class.primary]="action.kind !== 'delete'" [class.danger]="action.kind === 'delete'"
                [disabled]="saving() || !canSave(action)">
                {{ saving() ? 'Guardando…' : action.kind === 'delete' ? 'Confirmar eliminación' : action.kind === 'assign' ? 'Reasignar pieza' : 'Guardar' }}
              </button>
            }
          </div>
        </form>
      }
    </dialog>
  `,
  styles: [`
    .page {
      min-height: var(--page-min-height, 75vh);
      background: radial-gradient(ellipse at 50% 0, #241d13 0, transparent 40rem), linear-gradient(#0b0b0a, #10100f);
      color: #f7efe3;
    }
    .content { width: min(1120px, calc(100% - 2rem)); margin: 0 auto; padding: 2.5rem 0 4rem; }
    h1 { margin-bottom: 1.5rem; color: #fff8ed; font: 700 clamp(1.9rem, 4vw, 2.6rem) 'Playfair Display', serif; }
    h2 { font-size: 1.2rem; }
    h3 { font-size: 1rem; }
    .catalog { display: grid; grid-template-columns: minmax(230px, 1fr) minmax(0, 2fr); gap: 1.1rem; align-items: start; }
    .panel, dialog { border: 1px solid #554632; border-radius: 8px; background: #181715; }
    .panel { padding: clamp(1rem, 2vw, 1.4rem); }
    .unclassified { margin-bottom: 1.1rem; }
    .piece-count { color: #d4ac62; font-size: .9rem; }
    .panel-header, .subcategories li, .piece-list li, .actions {
      display: flex; flex-wrap: wrap; align-items: center; gap: .55rem .85rem;
    }
    .panel-header, .subcategories li, .piece-list li { justify-content: space-between; }
    .panel-header { margin-bottom: .85rem; }
    .subheading { border-top: 1px solid #3e352a; padding-top: 1rem; margin-top: 1rem; }
    ul { list-style: none; }
    .types { display: grid; gap: .35rem; }
    .button, .type-option {
      padding: .5rem .75rem; border: 1px solid #67543a; border-radius: 5px;
      background: transparent; color: #f7efe3; cursor: pointer; min-height: 42px; font-size: .9rem;
    }
    .button:hover:not(:disabled), .type-option:hover, .type-option.selected { background: #31291e; border-color: #d4ac62; }
    .button.primary { background: #d4ac62; color: #17120c; border-color: #d4ac62; font-weight: 650; }
    .button.primary:hover:not(:disabled) { background: #e8c585; }
    .button.danger { color: #ffaba7; border-color: #81534f; }
    .button:disabled { opacity: .55; cursor: default; }
    .type-option {
      display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
      gap: .15rem .5rem; width: 100%; text-align: left; overflow-wrap: anywhere;
    }
    .type-count { color: #c9b9a2; font-size: .78rem; }
    .subcategories li, .piece-list li { padding: .55rem 0; border-top: 1px solid #3e352a; overflow-wrap: anywhere; }
    .piece-information { display: grid; gap: .1rem; min-width: 0; }
    .piece-information a { color: #f7efe3; text-underline-offset: .2em; }
    .piece-information span, .affected-list span { color: #c9b9a2; font-size: .85rem; }
    .empty { color: #c9b9a2; }
    .status, .error { margin: .75rem 0; }
    .status { color: #dfc28f; }
    .dialog-status { margin: 0; }
    .error { color: #ffaba7; }
    dialog {
      inset: 0; margin: auto; padding: 1.35rem; color: #f7efe3;
      width: min(485px, calc(100% - 2rem)); max-height: calc(100dvh - 2rem);
      box-shadow: 0 24px 70px #0009;
    }
    dialog h2 { font-family: 'Playfair Display', serif; color: #f0d19a; }
    dialog::backdrop { background: rgba(0, 0, 0, .66); }
    dialog form { display: grid; gap: .7rem; }
    dialog label { margin-top: .2rem; }
    dialog input, dialog select {
      width: 100%; min-height: 44px; padding: .55rem .75rem; border: 1px solid #67543a;
      border-radius: 5px; background: #10100f; color: inherit; font: inherit;
    }
    .affected-list {
      max-height: min(31vh, 15rem); overflow: auto; border: 1px solid #554632; border-radius: 5px;
      background: #10100f;
    }
    .affected-list li { padding: .45rem .7rem; overflow-wrap: anywhere; }
    .affected-list li + li { border-top: 1px solid #3e352a; }
    .affected-list span { margin-right: .4rem; }
    .subcategory-actions li {
      display: flex; align-items: center; justify-content: space-between; gap: .75rem;
    }
    .subcategory-actions .button { flex-shrink: 0; }
    .dialog-actions { justify-content: flex-end; margin-top: .6rem; }
    button:focus-visible, input:focus-visible, select:focus-visible, a:focus-visible {
      outline: 2px solid #e8c585; outline-offset: 2px;
    }
    @media (max-width: 700px) { .catalog { grid-template-columns: 1fr; } }
  `]
})
export class ManageCategoriesComponent implements OnInit {
  private readonly categoryService = inject(CategoryService);
  readonly groups = this.categoryService.groups;
  readonly selectedKey = signal('');
  readonly selected = computed<CategoryGroup | undefined>(() =>
    this.groups().find(group => group.type === this.selectedKey()) ?? this.groups()[0]);
  readonly edit = signal<CatalogEdit | null>(null);
  readonly unclassified = signal<CatalogPiece[]>([]);
  readonly affected = signal<CatalogPiece[] | null>(null);
  readonly impactError = signal('');
  readonly assignmentType = signal('');
  readonly assignmentSubcategory = signal('');
  readonly destinationTypes = computed(() => this.groups().filter(group => group.subcategories.length));
  readonly destinationSubcategories = computed(() =>
    this.destinationTypes().find(group => group.type === this.assignmentType())?.subcategories ?? []);
  readonly destinationDetails = computed(() =>
    this.destinationSubcategories().find(subcategory => subcategory.key === this.assignmentSubcategory())?.details ?? []);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly editError = signal('');
  readonly message = signal('');
  name = '';
  assignmentDetail = '';

  ngOnInit() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const [, pieces] = await Promise.all([
        this.categoryService.getCategories(),
        this.categoryService.getUnclassifiedPieces()
      ]);
      this.unclassified.set(pieces);
    } catch (error) {
      this.loadError.set(this.errorMessage(error, 'No se ha podido cargar el catálogo.'));
    } finally {
      this.loading.set(false);
    }
  }

  open(dialog: HTMLDialogElement, action: CatalogEdit) {
    this.editError.set('');
    this.message.set('');
    this.affected.set(null);
    this.impactError.set('');
    this.name = action.kind === 'rename' ? action.subcategory?.label ?? action.type.label : '';
    this.edit.set(action);
    if (action.kind === 'assign') {
      const types = this.destinationTypes();
      const previous = types.find(type => type.type === action.piece.type);
      this.selectAssignmentType(previous?.type ?? (types.length === 1 ? types[0].type : ''));
    }
    if (dialog.open) {
      requestAnimationFrame(() => {
        if (dialog.open && this.edit() === action) {
          dialog.querySelector<HTMLElement>('#editor-heading')?.focus();
        }
      });
    } else {
      dialog.showModal();
    }
    if (action.kind === 'delete' && !this.typeHasSubcategories(action)) {
      void this.loadImpact(action);
    }
  }

  async loadImpact(action: CatalogDeletion) {
    this.impactError.set('');
    this.affected.set(null);
    try {
      const pieces = await this.categoryService.getAffectedPieces(action.type.type, action.subcategory?.key);
      if (this.edit() === action) this.affected.set(pieces);
    } catch (error) {
      if (this.edit() === action) {
        this.impactError.set(this.errorMessage(error, 'No se han podido comprobar las piezas asociadas.'));
      }
    }
  }

  pieceTypeLabel(piece: CatalogPiece): string {
    return piece.type ? this.categoryService.typeLabel(piece.type) ?? piece.type : 'Sin tipo';
  }

  selectAssignmentType(type: string) {
    this.assignmentType.set(type);
    this.selectAssignmentSubcategory('');
  }

  selectAssignmentSubcategory(key: string) {
    this.assignmentSubcategory.set(key);
    this.assignmentDetail = '';
  }

  typeHasSubcategories(action: CatalogDeletion): boolean {
    return !action.subcategory && action.type.subcategories.length > 0;
  }

  canSave(action: CatalogEdit): boolean {
    if (action.kind === 'delete') {
      return !this.typeHasSubcategories(action) && this.affected() !== null;
    }
    if (action.kind === 'assign') {
      const subcategory = this.destinationSubcategories().find(sub => sub.key === this.assignmentSubcategory());
      return !!subcategory && (!subcategory.details.length || subcategory.details.some(detail => detail.key === this.assignmentDetail));
    }
    return !!this.name.trim();
  }

  editTitle(action: CatalogEdit): string {
    if (action.kind === 'create') {
      return action.parent ? `Nueva subcategoría en ${action.parent.label}` : 'Nuevo tipo de pieza';
    }
    if (action.kind === 'assign') return 'Reasignar categoría';
    if (action.kind === 'delete' && this.typeHasSubcategories(action)) {
      return `Subcategorías de ${action.type.label}`;
    }
    const subject = action.subcategory ? 'subcategoría' : 'tipo';
    return action.kind === 'rename' ? `Renombrar ${subject}` : `Eliminar ${subject}`;
  }

  onCancel(event: Event) {
    if (this.saving()) event.preventDefault();
  }

  async save(dialog: HTMLDialogElement, action: CatalogEdit) {
    if (this.saving() || !this.canSave(action)) return;
    const label = this.name.trim();
    const returnToType = action.kind === 'delete' && action.returnToType;
    this.saving.set(true);
    this.editError.set('');
    try {
      if (action.kind === 'create') {
        if (action.parent) {
          await this.categoryService.saveSubcategory(action.parent.type, label);
        } else {
          await this.categoryService.saveType(label);
        }
      } else if (action.kind === 'rename') {
        if (action.subcategory) {
          await this.categoryService.saveSubcategory(action.type.type, label, action.subcategory.key);
        } else {
          await this.categoryService.saveType(label, action.type.type);
        }
      } else if (action.kind === 'assign') {
        await this.categoryService.assignPiece(action.piece.id, {
          type: this.assignmentType(),
          subcategory: this.assignmentSubcategory(),
          detail: this.assignmentDetail
        });
      } else if (action.subcategory) {
        await this.categoryService.deleteSubcategory(action.type.type, action.subcategory.key);
      } else {
        await this.categoryService.deleteType(action.type.type);
      }

      const confirmation = action.kind === 'delete'
        ? `Se ha eliminado «${action.subcategory?.label ?? action.type.label}».`
        : action.kind === 'assign' ? 'Pieza reasignada.' : 'Cambios guardados.';
      if (!returnToType) dialog.close();
      this.message.set(confirmation);
      await this.load();

      if (returnToType) {
        const type = this.groups().find(group => group.type === action.type.type);
        if (type && !this.loadError()) {
          this.open(dialog, { kind: 'delete', type });
          this.message.set(confirmation);
        } else {
          dialog.close();
        }
      } else if (!this.loadError() && action.kind === 'create' && !action.parent) {
        const created = this.groups().find(group => group.label === label);
        if (created) this.selectedKey.set(created.type);
      }
    } catch (error) {
      this.editError.set(this.errorMessage(error, 'No se ha podido aplicar el cambio.'));
      return;
    } finally {
      this.saving.set(false);
    }
  }

  private errorMessage(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && typeof error.error?.error === 'string'
      ? error.error.error
      : fallback;
  }
}
