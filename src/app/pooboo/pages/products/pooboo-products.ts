import { FormsModule } from '@angular/forms';
import { Component, OnInit, OnDestroy, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router, RouterModule } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { PoobooHeader } from '../../layout/pooboo-header/pooboo-header';
import { PoobooFooter } from '../../layout/pooboo-footer/pooboo-footer';
import { WishlistService } from '../../../services/wishlist.service';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-pooboo-products',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, PoobooHeader, PoobooFooter],
  templateUrl: './pooboo-products.html',
  styleUrl: './pooboo-products.scss'
})
export class PoobooProducts implements OnInit, OnDestroy {

  private api = '';

  products    : any[] = [];
  filtered    : any[] = [];
  loading     = true;
  error       = '';

  // 📄 Server pagination — "Load More" appends the next page.
  page        = 1;
  readonly pageSize = 24;
  hasMore     = false;
  loadingMore = false;

  selectedCategory = '';
  selectedAgeGroup = '';
  selectedGender   = '';

  // 🔍 Search & Sort (+ Tags, folded into the same dropdown)
  searchTerm = '';
  sortBy     = '';   // '' | 'price_asc' | 'price_desc' | 'newest' | 'tag:<tagName>'
  private searchSubject = new Subject<string>();
  private searchSub?: Subscription;

  categories = ['Clothing', 'Footwear', 'Innerwear', 'Nightwear'];
  ageGroups  = ['0-6 months', '6-12 months', '1-2 years', '2-3 years',
                '3-5 years', '5-7 years', '7-10 years', '10-12 years'];
  genders    = ['unisex', 'boy', 'girl'];

  // 🏷️ Tags — preset badges shown in a distinct color, custom tags shown as plain chips
  presetTags   = ['New', 'Bestseller', 'Sale'];
  allTags      : string[] = [];   // every distinct tag found across loaded products (listed inside the sort dropdown)
  selectedTags : string[] = [];   // currently active tag filter (single, chosen from the dropdown)

  // ✅ Wishlist
  justToggledId: number | null = null;
  private wishlistSub?: Subscription;
  private popTimeout: any;

  constructor(
    private http: HttpClient,
    private router: Router,
    private cdr: ChangeDetectorRef,  // 👈 add this
    private ngZone: NgZone,          // 👈 add this
    private wishlistService: WishlistService,
    private auth: AuthService
  ) {}

  ngOnInit() {
    if (this.auth.isLoggedIn()) {
      this.wishlistService.ensureLoaded();
    }
    this.wishlistSub = this.wishlistService.items$.subscribe(() => {
      this.ngZone.run(() => this.cdr.detectChanges());
    });

    // 🔍 Debounce search input (~300ms) before re-filtering
    this.searchSub = this.searchSubject.pipe(debounceTime(300)).subscribe(() => {
      this.ngZone.run(() => {
        this.applyFilters();
        this.cdr.detectChanges();
      });
    });

    this.loadPage(1);
  }

  private loadPage(page: number) {
    const first = page === 1;
    if (first) this.loading = true; else this.loadingMore = true;

    this.http.get<any[]>(`${this.api}/api/pooboo/products?page=${page}&limit=${this.pageSize}`).subscribe({
      next: (data) => {
        this.ngZone.run(() => {         // 👈 wrap in ngZone.run()
          // Only show apparel categories on the Products page
          // (fabrics & accessories have their own dedicated pages)
          const apparel = data.filter(p => this.categories.includes(p.category));
          this.products = first ? apparel : [...this.products, ...apparel];
          this.page     = page;
          this.hasMore  = data.length === this.pageSize;
          this.loading  = false;
          this.loadingMore = false;
          this.applyFilters();
          this.cdr.detectChanges();    // 👈 force CD
        });
      },
      error: () => {
        this.ngZone.run(() => {
          this.error   = 'Failed to load products.';
          this.loading = false;
          this.loadingMore = false;
          this.cdr.detectChanges();
        });
      }
    });
  }

  loadMore() {
    if (this.loading || this.loadingMore || !this.hasMore) return;
    this.loadPage(this.page + 1);
  }

  applyFilters() {
    const term = this.searchTerm.trim().toLowerCase();

    const ageMatches = (p: any, sel: string) => {
      if (!sel) return true;
      const groups = Array.isArray(p.age_groups) && p.age_groups.length ? p.age_groups : (p.age_group ? [p.age_group] : []);
      return groups.includes(sel);
    };
    // 🏷️ Refresh the dropdown's tag list to the current category/age/gender scope
    // (the active tag filter itself is excluded from the scope so the dropdown
    // doesn't collapse to just the one tag the user already picked).
    this.allTags = [...new Set(
      this.products
        .filter(p =>
          (!this.selectedCategory || p.category  === this.selectedCategory) &&
          ageMatches(p, this.selectedAgeGroup) &&
          (!this.selectedGender   || p.gender    === this.selectedGender)
        )
        .flatMap(p => p.tags || [])
    )];

    let result = this.products.filter(p => {
      const matchCat    = !this.selectedCategory || p.category  === this.selectedCategory;
      const matchAge    = ageMatches(p, this.selectedAgeGroup);
      const matchGender = !this.selectedGender   || p.gender    === this.selectedGender;
      const matchSearch = !term
        || (p.name?.toLowerCase().includes(term))
        || (p.product_code?.toLowerCase().includes(term));
      const matchTags = !this.selectedTags.length
        || this.selectedTags.some(t => (p.tags || []).includes(t));
      return matchCat && matchAge && matchGender && matchSearch && matchTags;
    });

    result = this.sortProducts(result);
    this.filtered = result;
  }

  // 🔍 Called on (input) — pushes into the debounced subject
  onSearchInput() {
    this.searchSubject.next(this.searchTerm);
  }

  // 🏷️ The "Sort" dropdown doubles as the tag filter — tag options are prefixed 'tag:<name>'
  onSortChange() {
    if (this.sortBy.startsWith('tag:')) {
      this.selectedTags = [this.sortBy.slice(4)];
    } else {
      this.selectedTags = [];
    }
    this.applyFilters();
  }

  isPresetTag(tag: string): boolean {
    return this.presetTags.includes(tag);
  }

  sortProducts(list: any[]): any[] {
    const sorted = [...list];
    switch (this.sortBy) {
      case 'price_asc':  return sorted.sort((a, b) => a.price - b.price);
      case 'price_desc': return sorted.sort((a, b) => b.price - a.price);
      case 'newest':     return sorted.sort((a, b) =>
                            new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      default:            return sorted;   // covers '' (Featured) and any 'tag:<name>' selection
    }
  }

  clearFilters() {
    this.selectedCategory = '';
    this.selectedAgeGroup = '';
    this.selectedGender   = '';
    this.searchTerm       = '';
    this.sortBy            = '';
    this.selectedTags      = [];
    this.filtered = [...this.products];  // 👈 spread here too
  }

  getImageUrl(img: string | null): string {
    if (!img) return 'assets/images/placeholder.png';
    return img.startsWith('http') ? img : `${this.api}/uploads/${img}`;
  }

  goToProduct(id: number) {
    this.router.navigate(['/pooboo/products', id]);
  }

  ngOnDestroy() {
    this.wishlistSub?.unsubscribe();
    this.searchSub?.unsubscribe();
    if (this.popTimeout) clearTimeout(this.popTimeout);
  }

  // ── Wishlist ─────────────────────────────────────

  isWishlisted(id: number): boolean {
    return this.wishlistService.isWishlisted('pooboo_product', id);
  }

  toggleWishlist(event: Event, product: any) {
    event.stopPropagation();

    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { redirect: this.router.url } });
      return;
    }

    this.justToggledId = product.id;
    if (this.popTimeout) clearTimeout(this.popTimeout);
    this.popTimeout = setTimeout(() => { this.justToggledId = null; }, 550);

    this.wishlistService.toggle({
      item_type: 'pooboo_product',
      item_id: product.id,
      brand: 'pooboo',
      product_name: product.name,
      product_code: product.product_code || '',
      image_url: product.image_url,
      price: product.price
    });
  }
}