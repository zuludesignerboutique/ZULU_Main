import { Component, OnInit, OnDestroy, Inject, PLATFORM_ID, HostListener, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { CartService } from '../../services/cart.service';
import { WishlistService } from '../../services/wishlist.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-product-view',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './product-view.html',
  styleUrl: './product-view.scss'
})
export class ProductView implements OnInit, OnDestroy {

  product: any;
  isLoading: boolean = true;
  isWishlisted: boolean = false;
  cartAdded: boolean = false;
  error: string | null = null;

  // ── Popup state ──────────────────────────────────
  showCartPopup: boolean = false;
  cartTotal: number = 0;
  cartCount: number = 0;

  // ── Size & Quantity ──────────────────────────────
  selectedSize: string | null = null;
  sizeError: boolean = false;
  quantity: number = 1;

  // ── Detail accordion ─────────────────────────────
  openDetail: string | null = null;

  // ── Share ─────────────────────────────────────────
  shareMenuOpen: boolean = false;
  linkCopied: boolean = false;

  // ── Customization ────────────────────────────────
  readonly WHATSAPP_NUMBER = '919384268548';
  customerName: string = '';
  isHoverDevice: boolean = true;
  customizeTooltipOpen: boolean = false;

  // ── Read more / less for description ──────────────
  descriptionExpanded = false;
  isDescriptionLong = false;

  imageBase: string = '/uploads/';

  // ── Gallery (multi-image support) ───────────────
  selectedImageUrl: string | null = null;

  @ViewChild('thumbTrack') thumbTrack?: ElementRef<HTMLElement>;

  private navStateProduct: any = null;
  private destroy$ = new Subject<void>();
  private popupTimer: any;
  private shareCloseTimer: any;

  private readonly CACHE_PREFIX = 'product_cache_';
  private readonly CACHE_TTL = 5 * 60 * 1000;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private cartService: CartService,
    private wishlistService: WishlistService,
    private auth: AuthService,
    @Inject(PLATFORM_ID) private platformId: Object,
    private cdr: ChangeDetectorRef
  ) {
    this.navStateProduct =
      this.router.getCurrentNavigation()?.extras?.state?.['product'] ?? null;
  }

  ngOnInit() {
    if (isPlatformBrowser(this.platformId) && typeof window.matchMedia === 'function') {
      this.isHoverDevice = window.matchMedia('(hover: hover)').matches;
    }
    if (this.auth.isLoggedIn()) {
      this.wishlistService.ensureLoaded();
      this.loadCustomerName();
    }
    this.wishlistService.items$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.loadWishlistState());

    const id = this.route.snapshot.params['id'];

    const historyStateProduct = isPlatformBrowser(this.platformId)
      ? (history.state?.product ?? null)
      : null;

    const stateProduct = this.navStateProduct ?? historyStateProduct;

    if (stateProduct && String(stateProduct.id) === String(id)) {
      this.product = stateProduct;
      this.selectedImageUrl = null;
      this.isLoading = false;
      this.saveProductToCache(stateProduct);
      this.loadWishlistState();
      this.checkDescriptionLength();
      this.fetchProductSilently(id);
      return;
    }

    const cached = this.getProductFromCache(id);
    if (cached) {
      this.product = cached;
      this.selectedImageUrl = null;
      this.isLoading = false;
      this.loadWishlistState();
      this.checkDescriptionLength();
      this.fetchProductSilently(id);
      return;
    }

    this.fetchProduct(id);
  }

  // ── Close share menu / customize tooltip on outside click ──
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.share-btn') && !target.closest('.share-menu')) {
      this.shareMenuOpen = false;
    }
    if (!target.closest('.customize-wrap')) {
      this.customizeTooltipOpen = false;
    }
  }

  // ── Cache ────────────────────────────────────────

  private saveProductToCache(product: any) {
    if (!isPlatformBrowser(this.platformId) || !product?.id) return;
    try {
      localStorage.setItem(
        this.CACHE_PREFIX + product.id,
        JSON.stringify({ data: product, savedAt: Date.now() })
      );
    } catch {}
  }

  private getProductFromCache(id: string | number): any | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      const raw = localStorage.getItem(this.CACHE_PREFIX + id);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (Date.now() - entry.savedAt > this.CACHE_TTL) {
        localStorage.removeItem(this.CACHE_PREFIX + id);
        return null;
      }
      return entry.data;
    } catch {
      return null;
    }
  }

  // ── Customer name (for WhatsApp customization) ──
  // Fetched once on page load (never on click) so the user-gesture → window.open
  // window stays intact on mobile — an async fetch between tap and open would
  // otherwise be blocked as a popup.
  private loadCustomerName() {
    this.http.get<any>('/api/users/me')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (user) => {
          if (user?.name) this.customerName = user.name;
        },
        error: () => {}
      });
  }

  // ── API ──────────────────────────────────────────

  private fetchProduct(id: string | number) {
    this.isLoading = true;
    this.error = null;
    // Single-row endpoint — previously this downloaded the entire products
    // catalog on every product page and picked one item client-side.
    this.http.get<any>(`/api/products/${id}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (found) => {
          if (found && found.id != null) {
            this.product = found;
            this.selectedImageUrl = null;
            this.saveProductToCache(found);
          } else {
            this.error = `Product with id "${id}" not found.`;
          }
          this.isLoading = false;
          this.loadWishlistState();
        },
        error: (err) => {
          this.error = err?.status === 404
            ? `Product with id "${id}" not found.`
            : 'Failed to load product.';
          this.isLoading = false;
        }
      });
  }

  private fetchProductSilently(id: string | number) {
    // Background refresh of a cached/state product — single row, not the catalog.
    this.http.get<any>(`/api/products/${id}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (found) => {
          if (found && found.id != null) {
            this.product = found;
            this.selectedImageUrl = null;
            this.saveProductToCache(found);
            this.checkDescriptionLength();
            this.cdr.detectChanges();
          }
        },
        error: () => {}
      });
  }

  // ── Gallery (multi-image) ───────────────────────

  // Gallery source: product_images rows when present, otherwise fall back to
  // the legacy single thumbnail so old products still render.
  get galleryImages(): any[] {
    if (this.product?.images?.length) return this.product.images;
    if (this.product?.image_url) {
      return [{ id: null, image_url: this.product.image_url, display_order: 1, label: '' }];
    }
    return [];
  }

  // The image shown in the main frame — first gallery image by default.
  get mainImageUrl(): string | null {
    if (this.selectedImageUrl) return this.selectedImageUrl;
    const first = this.galleryImages[0];
    return first ? first.image_url : null;
  }

  isActiveImage(image: any): boolean {
    return (this.selectedImageUrl || this.galleryImages[0]?.image_url) === image?.image_url;
  }

  selectImage(image: any, index?: number) {
    this.selectedImageUrl = image?.image_url || null;
    // Keep the active thumb visible inside the single-row carousel
    if (typeof index === 'number' && isPlatformBrowser(this.platformId)) {
      try {
        const track = this.thumbTrack?.nativeElement;
        const child = track?.children?.[index] as HTMLElement | undefined;
        child?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } catch {}
    }
  }

  scrollThumbs(dir: 1 | -1) {
    if (!isPlatformBrowser(this.platformId)) return;
    const el = this.thumbTrack?.nativeElement;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  // Re-created when the URL changes so the fade-in animation replays
  trackImage(_index: number, url: string | null): string | null {
    return url;
  }

  imageSrc(imageUrl: string): string {
    if (!imageUrl) return 'assets/images/placeholder.jpg';
    if (imageUrl.startsWith('http') || imageUrl.startsWith('assets/')) return imageUrl;
    return this.imageBase + imageUrl;
  }

  // ── Wishlist ─────────────────────────────────────

  private loadWishlistState() {
    if (!this.product) return;
    this.isWishlisted = this.wishlistService.isWishlisted('zulu_product', this.product.id);
  }

  toggleWishlist() {
    if (!this.product) return;

    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { redirect: this.router.url } });
      return;
    }

    this.wishlistService.toggle({
      item_type: 'zulu_product',
      item_id: this.product.id,
      brand: 'zulu',
      product_name: this.product.name,
      product_code: this.product.product_code || '',
      image_url: this.product.image_url,
      price: this.product.price
    }, (nowWishlisted) => {
      this.isWishlisted = nowWishlisted;
    });
  }

  // ── Cart + Popup ─────────────────────────────────

  addToCart() {
    if (!this.product) return;

    // Must be logged in to add to cart — send to login, remember where to come back to
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], {
        queryParams: { redirect: this.router.url }
      });
      return;
    }

    // Require a size selection only if this product actually has sizes
    const availableSizes = this.getAvailableSizes();
    if (availableSizes.length > 0 && !this.selectedSize) {
      this.sizeError = true;
      return;
    }

    // Add the product with the selected quantity and size
    const cart = this.cartService.getAll();
    const existing = cart.find(p => p.id === this.product.id && p.size === this.selectedSize);

    if (existing) {
      // Same product + same size already in cart — bump qty
      this.cartService.updateQty(this.product.id, (existing.qty || 1) + this.quantity, this.selectedSize ?? undefined);
    } else {
      // New item (or same product in a different size) — add with size
      this.cartService.add(this.product, this.selectedSize ?? undefined, this.quantity);
    }

    this.cartAdded = true;

    const allItems = this.cartService.getAll();
    this.cartCount = allItems.reduce((sum, p) => sum + (p.qty || 1), 0);
    this.cartTotal = allItems.reduce((sum, p) => sum + (p.price * (p.qty || 1)), 0);

    this.showCartPopup = true;

    setTimeout(() => (this.cartAdded = false), 2200);

    clearTimeout(this.popupTimer);
    this.popupTimer = setTimeout(() => (this.showCartPopup = false), 4000);
  }

  // ── Size ─────────────────────────────────────────

  getAvailableSizes(): string[] {
    // Array form from DB (e.g. sizes: ["S", "M", "L"])
    if (this.product?.sizes?.length) return this.product.sizes;

    // String form from DB (e.g. size: "S,M,L" or size: "M")
    if (this.product?.size) {
      const parts = (this.product.size as string)
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
      return parts;
    }

    // No size data — skip size gate entirely
    return [];
  }

  selectSize(size: string) {
    this.selectedSize = size;
    this.sizeError = false;
  }

  isSizeAvailable(size: string): boolean {
    return true;
  }

  toggleSizeChart() {
    // Implement size chart modal if needed
  }

  // ── Quantity ─────────────────────────────────────

  increaseQty() {
    this.quantity++;
  }

  decreaseQty() {
    if (this.quantity > 1) this.quantity--;
  }

  // ── Share ─────────────────────────────────────────

  toggleShareMenu() {
    this.shareMenuOpen = !this.shareMenuOpen;
    if (!this.shareMenuOpen) this.linkCopied = false;
  }

  shareVia(platform: string) {
    const url = isPlatformBrowser(this.platformId) ? window.location.href : '';
    const name = this.product?.name || 'this product';
    const text = `Check out ${name} — ${url}`;

    switch (platform) {
      case 'copy':
        if (isPlatformBrowser(this.platformId)) {
          navigator.clipboard.writeText(url).then(() => {
            this.linkCopied = true;
            clearTimeout(this.shareCloseTimer);
            this.shareCloseTimer = setTimeout(() => {
              this.linkCopied = false;
              this.shareMenuOpen = false;
            }, 1800);
          });
        }
        break;

      case 'whatsapp':
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
        this.shareMenuOpen = false;
        break;

      case 'facebook':
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank');
        this.shareMenuOpen = false;
        break;

      case 'twitter':
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
        this.shareMenuOpen = false;
        break;
    }
  }

  // ── WhatsApp Enquiry ─────────────────────────────

  getWhatsappLink(): string {
    const name = this.product?.name || 'this product';
    const price = this.product?.price ? `₹${this.product.price}` : '';
    const code = this.product?.product_code ? ` (${this.product.product_code})` : '';
    const size = this.selectedSize ? ` | Size: ${this.selectedSize}` : '';
    const msg = `Hi! I'm interested in ${name}${code} ${price}${size}. Please share more details.`;
    return `https://wa.me/${this.WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
  }

  // ── WhatsApp Customization ───────────────────────

  getProductUrl(): string {
    return isPlatformBrowser(this.platformId) ? window.location.href : '';
  }

  getCustomizationWhatsappLink(): string {
    const name = this.product?.name?.trim() || 'this product';
    const code = this.product?.product_code?.trim() || '';

    const lines = [
      `Hello ZULU,`,
      `I would like to customize this product.`,
      ``,
      `*Customer Name:* ${this.customerName || this.auth.getUserEmail()}`,
      `*Product Name:* ${name}`,
    ];
    if (code) lines.push(`*Product Code:* ${code}`);
    lines.push(
      `*Product Link:* ${this.getProductUrl()}`,
      ``,
      `Please let me know the available customization options and details.`
    );

    const text = encodeURIComponent(lines.join('\n'));
    return `https://wa.me/${this.WHATSAPP_NUMBER}?text=${text}`;
  }

  onCustomizeClick(): void {
    // Not logged in — follow the existing ZULU auth flow and return here after login
    if (!this.auth.isLoggedIn()) {
      this.router.navigate(['/login'], {
        queryParams: { redirect: this.router.url }
      });
      return;
    }

    // Touch devices have no hover — first tap reveals the tooltip, a second tap
    // (or the "Continue to WhatsApp" link inside it) opens WhatsApp.
    if (!this.isHoverDevice) {
      this.customizeTooltipOpen = !this.customizeTooltipOpen;
      return;
    }

    this.openCustomization();
  }

  openCustomization(): void {
    this.customizeTooltipOpen = false;
    if (isPlatformBrowser(this.platformId)) {
      window.open(this.getCustomizationWhatsappLink(), '_blank');
    }
  }

  // ── Rating ─────────────────────────────────────────
  get roundedRating(): number {
    const r = Number(this.product?.rating);
    return Number.isFinite(r) ? Math.round(r) : 0;
  }

  // ── Read more / less ─────────────────────────────
  checkDescriptionLength() {
    this.isDescriptionLong = (this.product?.description || '').length > 120;
    if (!this.isDescriptionLong) this.descriptionExpanded = false;
  }

  toggleDescription() {
    this.descriptionExpanded = !this.descriptionExpanded;
  }

  // ── Colour helper ─────────────────────────────────
  getColourHex(colour: string): string {
    if (!colour) return '#ccc';
    const map: Record<string, string> = {
      red: '#e05c5c', blue: '#5c7ee0', green: '#5cae6f', yellow: '#e0c45c',
      pink: '#e07caa', purple: '#9b5ce0', orange: '#e0895c', white: '#f5f3f0',
      black: '#1a1814', grey: '#9a9080', gray: '#9a9080', navy: '#2c3e6b',
      maroon: '#7b2c2c', beige: '#d4c5a9', gold: '#c8a96e', silver: '#aaa',
      brown: '#7b5c3c', teal: '#3c8c8c', cream: '#f5ede0', ivory: '#f5f0e0',
      rose: '#d4a0b0', peach: '#e0b48c', lavender: '#b0a0d4', coral: '#e07868',
    };
    return map[colour.toLowerCase().trim()] || '#c8a96e';
  }

  // ── Detail accordion ─────────────────────────────

  toggleDetail(key: string) {
    this.openDetail = this.openDetail === key ? null : key;
  }

  // ── Reviews ─────────────────────────────────────

  writeReview() {
    this.router.navigate(['/reviews'], {
      queryParams: {
        brand: 'zulu',
        productId: this.product?.id,
        productName: this.product?.name,
        write: '1',
      },
    });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    clearTimeout(this.popupTimer);
    clearTimeout(this.shareCloseTimer);
  }
}