import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import VisualSearch from './components/VisualSearch';
import './App.css';

const PAGE_SIZE = 12;
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="M4.5 10h11M10.5 5l5 5-5 5" />
    </svg>
  );
}

function getSimilarityScore(product) {
  const score = Number(product.score);
  return Number.isFinite(score) ? score : -1;
}

function App() {
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loadedPage, setLoadedPage] = useState(null);
  const [catalogRequestError, setCatalogRequestError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const resultsRef = useRef(null);
  const catalogLoading = loadedPage !== catalogPage;
  const catalogError = catalogRequestError?.page === catalogPage
    ? catalogRequestError.message
    : '';

  useEffect(() => {
    const controller = new AbortController();

    axios.get(`${API_BASE_URL}/products`, {
      params: { page: catalogPage, limit: PAGE_SIZE },
      signal: controller.signal
    })
      .then(({ data }) => {
        if (!Array.isArray(data.products)) {
          throw new Error('The product response has an invalid format.');
        }
        setCatalogProducts(data.products);
        setTotalProducts(data.total);
        setTotalPages(data.totalPages);
        setCatalogRequestError(null);
        setLoadedPage(catalogPage);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setCatalogRequestError({
          page: catalogPage,
          message: error.response?.data?.message || error.message || 'Could not load products. Please try again.'
        });
        setLoadedPage(catalogPage);
      });

    return () => controller.abort();
  }, [catalogPage]);

  useEffect(() => {
    if (hasSearched) {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [hasSearched, searchResults]);

  const handleResults = (matches) => {
    setSearchResults(
      matches.slice().sort((left, right) => getSimilarityScore(right) - getSimilarityScore(left))
    );
    setHasSearched(true);
  };

  const displayedProducts = hasSearched ? searchResults : catalogProducts;

  return (
    <div className="storefront">
      <header className="site-header">
        <a className="brand" href="#" aria-label="Atelier Lune home">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span className="brand-name">ATELIER LUNE</span>
        </a>
        <span className="header-label">FINE JEWELRY</span>
      </header>

      <main>
        <section className="search-page" id="visual-search">
          <div className="search-intro">
            <p className="eyebrow">VISUAL SEARCH</p>
            <h1>Find a piece that <em>feels like you.</em></h1>
            <p>Upload a jewelry image to discover similar pieces from our collection.</p>
          </div>

          <VisualSearch onResults={handleResults} />
        </section>

        <section className="results-section" ref={resultsRef} aria-live="polite">
          {hasSearched ? (
            <div className="results-heading">
              <h2>Similar pieces</h2>
              <span>
                {searchResults.length} {searchResults.length === 1 ? 'match' : 'matches'} · Highest similarity first
              </span>
              <button className="browse-all-button" type="button" onClick={() => setHasSearched(false)}>
                Browse all products
              </button>
            </div>
          ) : (
            <div className="results-heading">
              <h2>All products</h2>
              <span>{totalProducts.toLocaleString('en-US')} pieces</span>
            </div>
          )}

          {catalogError && !hasSearched ? (
            <p className="empty-results" role="alert">{catalogError}</p>
          ) : catalogLoading && !hasSearched ? (
            <p className="empty-results" role="status">Loading products…</p>
          ) : displayedProducts.length > 0 ? (
            <div className="product-grid">
              {displayedProducts.map((product) => {
                const name = product.name || product.title || 'Fine jewelry';
                const productKey = product._id || product.productId || name;
                const price = Number(product.price);
                const score = hasSearched ? getSimilarityScore(product) : -1;
                const similarity = score >= 0
                  ? `${Math.round(Math.min(score, 1) * 100)}% similar`
                  : null;

                return (
                  <article className="product-card" key={productKey}>
                    <div className="product-image-wrap">
                      <img src={product.imageUrl} alt={name} loading="lazy" />
                    </div>
                    <div className="product-details">
                      <h3>{name}</h3>
                      <div className="product-meta">
                        <p>{Number.isFinite(price) ? `$${price.toLocaleString('en-US')}` : 'Price on request'}</p>
                        {similarity && <span>{similarity}</span>}
                      </div>
                      {product.productUrl && (
                        <a href={product.productUrl} target="_blank" rel="noreferrer">
                          View piece <ArrowIcon />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="empty-results">
              {hasSearched ? 'Try another image with a clear view of the jewelry.' : 'No products found.'}
            </p>
          )}

          {!hasSearched && totalPages > 1 && (
            <nav className="pagination" aria-label="Product pages">
              <button
                type="button"
                onClick={() => setCatalogPage((page) => page - 1)}
                disabled={catalogPage <= 1 || catalogLoading}
              >
                Previous
              </button>
              <span>Page {catalogPage} of {totalPages}</span>
              <button
                type="button"
                onClick={() => setCatalogPage((page) => page + 1)}
                disabled={catalogPage >= totalPages || catalogLoading}
              >
                Next
              </button>
            </nav>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
