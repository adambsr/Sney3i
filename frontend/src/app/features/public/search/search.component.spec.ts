import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of } from 'rxjs';
import { SearchComponent } from './search.component';
import { CategoryService } from '../../../core/services/category.service';

describe('SNY-27 / SNY-11 - SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let http: HttpTestingController;
  const category = { id: 'qa-cat', name: 'QA', sous_categories: [] };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [SearchComponent],
      imports: [HttpClientTestingModule, FormsModule, RouterTestingModule, NoopAnimationsModule,
        MatIconModule, MatSelectModule, MatPaginatorModule, MatProgressSpinnerModule],
      providers: [{ provide: CategoryService, useValue: { getCategories: () => of([category]) } }]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SearchComponent);
  });

  afterEach(() => http.verify());

  it('renders ordered results then a clear empty state after filters return no matches', async () => {
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/services')).flush({message:'success',data:{data:[],total:0}});
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    c.selectedRegion = 'Sfax';
    c.sortBy = 'price';
    c.order = 'asc';
    c.selectCategory(category as any);
    const filtered = http.expectOne(r => r.url.endsWith('/services') &&
      r.params.get('categoryId') === 'qa-cat' && r.params.get('region') === 'Sfax' &&
      r.params.get('sortBy') === 'price' && r.params.get('order') === 'asc');
    filtered.flush({message:'success',data:{data:[
      {id:'a', title:'QA A',price:20},{id:'b', title:'QA B',price:50}],total:2}});
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Array.from(root.querySelectorAll('.provider-card h4')).map(x=>x.textContent?.trim())).toEqual(['QA A','QA B']);
    expect(root.querySelector('.no-results')).toBeNull();
    c.selectedRegion = 'Tozeur';
    c.loadServices(true);
    fixture.detectChanges();
    expect(root.querySelector('.loading-spinner')).not.toBeNull();
    http.expectOne(r => r.url.endsWith('/services') && r.params.get('region') === 'Tozeur' &&
      r.params.get('categoryId') === 'qa-cat').flush({message:'success',data:{data:[],total:0}});
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelectorAll('.provider-card').length).toBe(0);
    expect(root.querySelector('.loading-spinner')).toBeNull();
    expect(root.querySelector('.results-count')?.textContent?.trim()).toBe('0 services found');
    expect(root.querySelector('.no-results h3')?.textContent?.trim()).toBe('No services found');
    expect(root.querySelector('.no-results p')?.textContent?.trim()).toBe('Try adjusting your filters or search terms.');
  });
});
