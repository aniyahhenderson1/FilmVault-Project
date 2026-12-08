
$(function () {
  'use strict';

  // ==========================================
  // FILMVAULT - APPLICATION CONFIGURATION
  // ==========================================
  // Waits until the HTML document is fully loaded
  // before running the application.

  // TMDB API configuration
  const API_KEY = '6a21046bd782cac103b7ff5c5b617a52';
  const API_BASE = 'https://api.themoviedb.org/3';
  const IMG_BASE = 'https://image.tmdb.org/t/p/';

  // Browser storage key for saved favorites
  const FAV_KEY = 'filmvault_favorites';


  // ==========================================
  // APPLICATION STATE
  // ==========================================
  // Stores information the application needs to remember
  // while users navigate between different sections.

  const state = {
    homeList: 'popular',
    browse: { type: 'movie', genre: '', sort: 'popularity.desc', page: 1 },
    genres: { movie: [], tv: [] },
    lastRetry: null
  };


  // ==========================================
  // HELPER FUNCTIONS
  // ==========================================
  // Reusable functions that support multiple features.

  // Escapes text before inserting it into HTML.
  // This helps prevent unsafe content from being rendered.
  function esc(str) {
    return $('<div>').text(str == null ? '' : String(str)).html();
  }

  // Sends AJAX GET requests to the TMDB API.
  // TMDB responds with JSON data containing movie and TV information.
  function api(path, params) {
    return $.ajax({
      url: API_BASE + path,
      method: 'GET',
      dataType: 'json',
      data: $.extend({ api_key: API_KEY, language: 'en-US' }, params || {}),
      timeout: 10000
    });
  }

  // Updates the live status message for accessibility.
  function announce(msg) { $('#live-status').text(msg); }

  // Shows or hides the loading indicator.
  function showLoading() { $('#loading').prop('hidden', false); }
  function hideLoading() { $('#loading').prop('hidden', true); }

  // Displays an error message and provides an optional retry action.
  function showError(xhr, retryFn) {
    let msg = 'Something went wrong. Please try again.';
    if (xhr && xhr.status === 401) msg = 'Invalid or missing TMDB API key. Check API_KEY in app.js.';
    else if (xhr && xhr.status === 404) msg = 'We could not find that title.';
    else if (xhr && xhr.status === 429) msg = 'Too many requests. Please wait a moment and retry.';
    else if (xhr && (xhr.statusText === 'timeout' || xhr.status === 0)) msg = 'Network problem or request timed out. Check your connection.';
    $('#error-msg').text(msg);
    $('#error').prop('hidden', false);
    state.lastRetry = retryFn || null;
    $('#error-retry').prop('hidden', !retryFn);
  }

  function clearError() { $('#error').prop('hidden', true); }

  // Builds a TMDB image URL when a poster is available.
  function posterUrl(path, size) {
    return path ? IMG_BASE + (size || 'w342') + path : null;
  }

  // Gets the release year and title from an API result.
  // Supports both movies and TV shows.
  function yearOf(item) {
    const d = item.release_date || item.first_air_date || '';
    return d ? d.slice(0, 4) : 'N/A';
  }

  function titleOf(item) { return item.title || item.name || 'Untitled'; }


  // ==========================================
  // FAVORITES - BROWSER LOCAL STORAGE
  // ==========================================
  // Allows users to save and remove favorite titles.
  // Favorites remain saved in the browser after refreshing.

  // Retrieves the saved favorites from localStorage.
  function getFavs() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; }
    catch (e) { return []; }
  }

  // Saves the updated favorites list and refreshes the counter.
  function saveFavs(list) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
    $('#fav-count').text(list.length);
  }

  // Checks whether a movie or TV show is already a favorite.
  function isFav(type, id) {
    return getFavs().some(f => f.type === type && f.id === id);
  }

  // Adds a title to favorites or removes it if already saved.
  function toggleFav(entry) {
    let favs = getFavs();
    const idx = favs.findIndex(f => f.type === entry.type && f.id === entry.id);
    if (idx >= 0) { favs.splice(idx, 1); announce(entry.title + ' removed from favorites.'); }
    else { favs.push(entry); announce(entry.title + ' added to favorites.'); }
    saveFavs(favs);
  }


  // ==========================================
  // DYNAMIC CONTENT RENDERING
  // ==========================================
  // Converts information received from TMDB into
  // movie and TV show cards displayed on the page.

  // Creates the HTML for an individual movie or TV card.
  function cardHtml(item, type) {
    const id = item.id;
    const title = titleOf(item);
    const img = posterUrl(item.poster_path);
    const rating = item.vote_average ? item.vote_average.toFixed(1) + ' / 10' : 'No rating';
    const pressed = isFav(type, id);
    const label = (pressed ? 'Remove ' : 'Add ') + title + (pressed ? ' from favorites' : ' to favorites');
    return '' +
      '<article class="card">' +
        '<a class="card-link" href="#/detail/' + type + '/' + id + '">' +
          (img ? '<img src="' + img + '" alt="Poster for ' + esc(title) + '" loading="lazy">'
               : '<div class="poster-placeholder" role="img" aria-label="No poster available for ' + esc(title) + '">No poster</div>') +
          '<div class="card-body">' +
            '<h3 class="card-title">' + esc(title) + '</h3>' +
            '<p class="card-meta">' + yearOf(item) + ' &middot; ' + (type === 'tv' ? 'TV' : 'Movie') + '</p>' +
            '<p class="card-meta">&#9733; ' + esc(rating) + '</p>' +
          '</div>' +
        '</a>' +
        '<button type="button" class="fav-btn" aria-pressed="' + pressed + '" aria-label="' + esc(label) + '"' +
          ' data-id="' + id + '" data-type="' + type + '" data-title="' + esc(title) + '"' +
          ' data-poster="' + esc(item.poster_path || '') + '" data-rating="' + (item.vote_average || 0) + '"' +
          ' data-year="' + esc(yearOf(item)) + '">' + (pressed ? '&#9829;' : '&#9825;') + '</button>' +
      '</article>';
  }

  // Displays a collection of cards inside the selected page section.
  function renderGrid($el, items, type, emptyMsg) {
    if (!items.length) {
      $el.html('<p class="empty">' + esc(emptyMsg || 'No results found.') + '</p>');
      return;
    }
    $el.html(items.map(i => cardHtml(i, i.media_type && i.media_type !== 'person' ? i.media_type : type)).join(''));
  }

  // Creates Previous and Next buttons for navigating API results.
  function renderPagination($nav, page, totalPages, onChange) {
    const max = Math.min(totalPages || 1, 500); // TMDB caps at 500
    $nav.empty();
    if (max <= 1) return;
    const $prev = $('<button type="button" class="btn btn-secondary">&larr; Previous</button>').prop('disabled', page <= 1);
    const $next = $('<button type="button" class="btn btn-secondary">Next &rarr;</button>').prop('disabled', page >= max);
    const $info = $('<span aria-live="polite"></span>').text('Page ' + page + ' of ' + max);
    $prev.on('click', () => onChange(page - 1));
    $next.on('click', () => onChange(page + 1));
    $nav.append($prev, $info, $next);
  }


  // ==========================================
  // SINGLE-PAGE APPLICATION NAVIGATION
  // ==========================================
  // Switches between application views without
  // loading a completely new HTML page.
  // jQuery hides the current view and displays the selected view.

  function showView(name, headingSelector, announceText) {
    $('.view').prop('hidden', true);
    $('#view-' + name).prop('hidden', false);
    $('[data-nav]').removeClass('active').removeAttr('aria-current');
    $('[data-nav="' + name + '"]').addClass('active').attr('aria-current', 'page');
    clearError();
    document.title = (announceText ? announceText + ' - ' : '') + 'FilmVault';
    announce(announceText || '');
    const $h = $(headingSelector);
    if ($h.length) { $h.trigger('focus'); }
    window.scrollTo(0, 0);
  }


  // ==========================================
  // VIEW 1: HOME
  // ==========================================
  // Loads popular movies and TV shows from TMDB.
  // Two AJAX requests retrieve both sets of recommendations.
  // Results are displayed dynamically without a page refresh.

  function loadHome() {
    showView('home', '#home-title', 'Home');
    const list = state.homeList;
    showLoading();
    $.when(api('/movie/' + list), api('/tv/' + list))
      .done(function (m, t) {
        renderGrid($('#home-movies'), m[0].results.slice(0, 12), 'movie');
        renderGrid($('#home-tv'), t[0].results.slice(0, 12), 'tv');
      })
      .fail(xhr => showError(xhr, loadHome))
      .always(hideLoading);
  }

  // Allows users to switch between different recommendation lists.
  $('.tab').on('click', function () {
    state.homeList = $(this).data('list');
    $('.tab').attr('aria-pressed', 'false');
    $(this).attr('aria-pressed', 'true');
    loadHome();
  });


  // ==========================================
  // VIEW 2: BROWSE
  // ==========================================
  // Lets users explore movies and TV shows.
  // Includes genre filters, sorting options, and pagination.

  // Retrieves genre information from TMDB.
  // Previously loaded genres are reused from application state.
  function loadGenres(type) {
    if (state.genres[type].length) return $.Deferred().resolve().promise();
    return api('/genre/' + type + '/list').done(function (res) {
      state.genres[type] = res.genres;
    });
  }

  // Populates the genre dropdown using the retrieved API data.
  function fillGenreSelect() {
    const type = state.browse.type;
    const $sel = $('#filter-genre').empty().append('<option value="">All genres</option>');
    state.genres[type].forEach(g => $sel.append($('<option>').val(g.id).text(g.name)));
    $sel.val(state.browse.genre);
  }

  // Loads the selected movie or TV category and applies filters.
  function loadBrowse() {
    showView('browse', '#browse-title', 'Browse');
    const b = state.browse;
    $('#filter-type').val(b.type);
    $('#filter-sort').val(b.sort);
    showLoading();
    loadGenres(b.type).done(fillGenreSelect).fail(xhr => showError(xhr, loadBrowse));

    let sort = b.sort;
    if (sort.indexOf('date') === 0) {
      sort = (b.type === 'movie' ? 'primary_release_date' : 'first_air_date') + '.' + sort.split('.')[1];
    }
    const params = { sort_by: sort, page: b.page, include_adult: false };
    if (b.genre) params.with_genres = b.genre;
    if (b.sort === 'vote_average.desc') params['vote_count.gte'] = 300;
    if (b.sort === 'date.desc') {
      params[b.type === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte'] = new Date().toISOString().slice(0, 10);
      params['vote_count.gte'] = 10;
    }

    api('/discover/' + b.type, params)
      .done(function (res) {
        renderGrid($('#browse-grid'), res.results, b.type, 'No titles match these filters.');
        renderPagination($('#pagination'), res.page, res.total_pages, function (p) {
          state.browse.page = p; loadBrowse();
        });
        announce('Showing ' + res.results.length + ' results, page ' + res.page);
      })
      .fail(xhr => showError(xhr, loadBrowse))
      .always(hideLoading);
  }

  // Updates the browse results when a filter changes.
  $('#filter-type').on('change', function () {
    state.browse.type = this.value; state.browse.genre = ''; state.browse.page = 1; loadBrowse();
  });
  $('#filter-genre').on('change', function () {
    state.browse.genre = this.value; state.browse.page = 1; loadBrowse();
  });
  $('#filter-sort').on('change', function () {
    state.browse.sort = this.value; state.browse.page = 1; loadBrowse();
  });
  $('#filter-form').on('submit', e => e.preventDefault());


  // ==========================================
  // SEARCH RESULTS
  // ==========================================
  // Searches TMDB for movies and TV shows.
  // Results are displayed dynamically and can be paginated.

  function loadSearch(query, page) {
    page = page || 1;
    showView('search', '#search-title', 'Search results for ' + query);
    $('#search-title').text('Search results for "' + query + '"');
    showLoading();
    api('/search/multi', { query: query, page: page, include_adult: false })
      .done(function (res) {
        const items = res.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv');
        renderGrid($('#search-grid'), items, 'movie', 'No movies or TV shows found for "' + query + '".');
        renderPagination($('#search-pagination'), res.page, res.total_pages, function (p) {
          location.hash = '#/search/' + encodeURIComponent(query) + '/' + p;
        });
        announce(items.length + ' results found for ' + query);
      })
      .fail(xhr => showError(xhr, () => loadSearch(query, page)))
      .always(hideLoading);
  }

  // Handles search form submissions and validates user input.
  $('#search-form').on('submit', function (e) {
    e.preventDefault();
    const q = $.trim($('#search-input').val());
    if (!q) { announce('Please enter a search term.'); $('#search-input').trigger('focus'); return; }
    hideSuggestions();
    location.hash = '#/search/' + encodeURIComponent(q) + '/1';
  });


  // ==========================================
  // SEARCH AUTOCOMPLETE
  // ==========================================
  // Displays suggestions while the user types.
  // Uses a short delay to reduce unnecessary API requests.
  // Supports keyboard navigation with the arrow keys,
  // Enter to select, and Escape to close suggestions.

  let suggestTimer = null;
  let activeIdx = -1;
  const $input = $('#search-input');
  const $sug = $('#suggestions');

  // Closes the suggestion list and resets its accessibility attributes.
  function hideSuggestions() {
    $sug.prop('hidden', true).empty();
    $input.attr('aria-expanded', 'false').removeAttr('aria-activedescendant');
    activeIdx = -1;
  }

  // Tracks the currently highlighted autocomplete suggestion.
  function setActive(idx) {
    const $items = $sug.children('li');
    $items.attr('aria-selected', 'false');
    activeIdx = idx;
    if (idx >= 0 && idx < $items.length) {
      const $a = $items.eq(idx).attr('aria-selected', 'true');
      $input.attr('aria-activedescendant', $a.attr('id'));
    } else {
      $input.removeAttr('aria-activedescendant');
    }
  }

  // Requests matching titles after the user pauses typing.
  $input.on('input', function () {
    clearTimeout(suggestTimer);
    const q = $.trim(this.value);
    if (q.length < 2) { hideSuggestions(); return; }
    suggestTimer = setTimeout(function () {
      api('/search/multi', { query: q, page: 1 }).done(function (res) {
        const items = res.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv').slice(0, 6);
        if (!items.length) { hideSuggestions(); return; }
        $sug.html(items.map(function (it, i) {
          const img = posterUrl(it.poster_path, 'w92');
          return '<li role="option" id="sug-' + i + '" aria-selected="false" data-type="' + it.media_type + '" data-id="' + it.id + '">' +
            (img ? '<img src="' + img + '" alt="">' : '<span class="poster-placeholder" style="width:32px;height:48px" aria-hidden="true"></span>') +
            '<span>' + esc(titleOf(it)) + '<small>' + yearOf(it) + ' &middot; ' + (it.media_type === 'tv' ? 'TV' : 'Movie') + '</small></span></li>';
        }).join('')).prop('hidden', false);
        $input.attr('aria-expanded', 'true');
        activeIdx = -1;
        announce(items.length + ' suggestions available. Use up and down arrows to review.');
      }); // suggestion failures are silent on purpose; the full search still reports errors
    }, 300);
  });

  // Allows users to navigate and select suggestions with the keyboard.
  $input.on('keydown', function (e) {
    const n = $sug.children('li').length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); setActive((activeIdx + 1) % n); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setActive((activeIdx - 1 + n) % n); }
    else if (e.key === 'Escape') { hideSuggestions(); }
    else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      const $a = $sug.children('li').eq(activeIdx);
      hideSuggestions();
      location.hash = '#/detail/' + $a.data('type') + '/' + $a.data('id');
    }
  });

  // Opens the selected title when a suggestion is clicked.
  $sug.on('mousedown', 'li', function (e) {
    e.preventDefault();
    const t = $(this).data('type'), id = $(this).data('id');
    hideSuggestions();
    location.hash = '#/detail/' + t + '/' + id;
  });
  $input.on('blur', () => setTimeout(hideSuggestions, 150));


  // ==========================================
  // VIEW 3: MOVIE AND TV DETAILS
  // ==========================================
  // Loads detailed information for a selected title.
  // The request also retrieves credits and video information.
  // Displays the poster, rating, genres, overview, cast,
  // trailer link, and favorites control.

  function loadDetail(type, id) {
    showView('detail', null, 'Details');
    $('#detail-body').empty();
    showLoading();
    api('/' + type + '/' + id, { append_to_response: 'credits,videos' })
      .done(function (d) {
        const title = titleOf(d);
        const img = posterUrl(d.poster_path, 'w500');
        const runtime = type === 'movie'
          ? (d.runtime ? d.runtime + ' min' : '')
          : (d.number_of_seasons ? d.number_of_seasons + ' season(s)' : '');
        const genres = (d.genres || []).map(g => '<li>' + esc(g.name) + '</li>').join('');
        const cast = ((d.credits && d.credits.cast) || []).slice(0, 8).map(function (c) {
          const p = posterUrl(c.profile_path, 'w185');
          return '<li>' + (p ? '<img src="' + p + '" alt="Photo of ' + esc(c.name) + '" loading="lazy">'
                              : '<div class="poster-placeholder" role="img" aria-label="No photo of ' + esc(c.name) + '">No photo</div>') +
                 '<strong>' + esc(c.name) + '</strong><small>' + esc(c.character || '') + '</small></li>';
        }).join('');
        const trailer = ((d.videos && d.videos.results) || []).find(v => v.site === 'YouTube' && v.type === 'Trailer');
        const pressed = isFav(type, d.id);

        document.title = title + ' - FilmVault';
        $('#detail-body').html(
          '<div class="detail">' +
            '<div>' + (img ? '<img class="detail-poster" src="' + img + '" alt="Poster for ' + esc(title) + '">'
                           : '<div class="poster-placeholder" role="img" aria-label="No poster available">No poster</div>') + '</div>' +
            '<div>' +
              '<h1 id="detail-title" tabindex="-1">' + esc(title) + ' <small>(' + yearOf(d) + ')</small></h1>' +
              (d.tagline ? '<p class="tagline">' + esc(d.tagline) + '</p>' : '') +
              '<p><span class="rating">&#9733; ' + (d.vote_average ? d.vote_average.toFixed(1) : 'N/A') + ' / 10</span>' +
                ' (' + (d.vote_count || 0) + ' votes)' + (runtime ? ' &middot; ' + esc(runtime) : '') + '</p>' +
              '<ul class="chips" aria-label="Genres">' + genres + '</ul>' +
              '<h2>Overview</h2><p>' + esc(d.overview || 'No overview available.') + '</p>' +
              '<p><button type="button" class="btn fav-toggle" aria-pressed="' + pressed + '">' +
                (pressed ? '&#9829; Remove from favorites' : '&#9825; Add to favorites') + '</button> ' +
                (trailer ? '<a class="btn btn-secondary" href="https://www.youtube.com/watch?v=' + esc(trailer.key) + '" target="_blank" rel="noopener">Watch trailer (opens YouTube in a new tab)</a>' : '') +
              '</p>' +
              (cast ? '<h2>Top cast</h2><ul class="cast">' + cast + '</ul>' : '') +
            '</div>' +
          '</div>'
        );

        // Updates the favorites button when clicked.
        $('#detail-body .fav-toggle').on('click', function () {
          toggleFav({ id: d.id, type: type, title: title, poster: d.poster_path || '', rating: d.vote_average || 0, year: yearOf(d) });
          const now = isFav(type, d.id);
          $(this).attr('aria-pressed', now).html(now ? '&#9829; Remove from favorites' : '&#9825; Add to favorites');
        });

        announce('Showing details for ' + title);
        $('#detail-title').trigger('focus');
      })
      .fail(xhr => showError(xhr, () => loadDetail(type, id)))
      .always(hideLoading);
  }

  // Returns users to the previous view or the home page.
  $('#back-btn').on('click', function () {
    if (history.length > 1) history.back(); else location.hash = '#/home';
  });


  // ==========================================
  // VIEW 4: FAVORITES
  // ==========================================
  // Retrieves saved titles from localStorage
  // and displays them in the favorites section.
  // Displays an empty-state message when no titles are saved.

  function loadFavorites() {
    showView('favorites', '#fav-title', 'Favorites');
    const favs = getFavs();
    if (!favs.length) {
      $('#fav-grid').html('<p class="empty">No favorites yet. Use the heart button on any title to save it here.</p>');
      return;
    }
    const items = favs.map(f => ({
      id: f.id, title: f.title, poster_path: f.poster || null,
      vote_average: f.rating, release_date: f.year === 'N/A' ? '' : f.year, media_type: f.type
    }));
    renderGrid($('#fav-grid'), items, 'movie');
  }

  // Handles favorite button clicks on dynamically created cards.
  // Event delegation allows this to work with content added later.
  $(document).on('click', '.fav-btn', function (e) {
    e.preventDefault();
    const $b = $(this);
    toggleFav({
      id: Number($b.data('id')), type: $b.data('type'), title: $b.data('title'),
      poster: $b.data('poster') || '', rating: Number($b.data('rating')) || 0, year: String($b.data('year'))
    });
    const now = isFav($b.data('type'), Number($b.data('id')));
    const title = $b.data('title');
    $b.attr({ 'aria-pressed': now, 'aria-label': (now ? 'Remove ' : 'Add ') + title + (now ? ' from favorites' : ' to favorites') })
      .html(now ? '&#9829;' : '&#9825;');
    if (location.hash === '#/favorites') loadFavorites();
  });


  // ==========================================
  // ERROR RECOVERY
  // ==========================================
  // Allows users to retry a failed request when possible.
  $('#error-retry').on('click', function () { if (state.lastRetry) { clearError(); state.lastRetry(); } });


  // ==========================================
  // APPLICATION ROUTER
  // ==========================================
  // Reads the URL hash and determines which view to display.
  // Hash-based routing allows navigation without a full reload.
  //
  // Examples:
  // #/home
  // #/browse
  // #/search/movie/1
  // #/detail/movie/123
  // #/favorites

  function route() {
    const parts = (location.hash || '#/home').replace(/^#\/?/, '').split('/');
    switch (parts[0]) {
      case 'browse':    loadBrowse(); break;
      case 'favorites': loadFavorites(); break;
      case 'search':    loadSearch(decodeURIComponent(parts[1] || ''), parseInt(parts[2], 10) || 1); break;
      case 'detail':
        if ((parts[1] === 'movie' || parts[1] === 'tv') && /^\d+$/.test(parts[2] || '')) loadDetail(parts[1], parts[2]);
        else location.hash = '#/home';
        break;
      default:          loadHome();
    }
  }


  // ==========================================
  // APPLICATION INITIALIZATION
  // ==========================================
  // Listens for URL changes, initializes the favorites
  // counter, and loads the first application view.

  $(window).on('hashchange', route);
  saveFavs(getFavs());
  route();

});
