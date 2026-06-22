document.addEventListener('DOMContentLoaded', () => {
    // Elements
    const apiKeyInput = document.getElementById('api-key-input');
    const saveApiKeyBtn = document.getElementById('save-api-key-btn');
    const apiKeyStatus = document.getElementById('api-key-status');
    const searchInput = document.getElementById('search-input');
    const searchBtn = document.getElementById('search-btn');
    const searchStatus = document.getElementById('search-status');
    const resultsTbody = document.getElementById('results-tbody');
    const downloadCsvBtn = document.getElementById('download-csv-btn');

    let currentResults = [];

    // Load API Key on startup
    const savedApiKey = localStorage.getItem('youtube_api_key');
    if (savedApiKey) {
        apiKeyInput.value = savedApiKey;
    }

    // Save API Key
    saveApiKeyBtn.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        if (key) {
            localStorage.setItem('youtube_api_key', key);
            apiKeyStatus.textContent = 'API 키가 저장되었습니다.';
            apiKeyStatus.className = 'status-message status-success';
        } else {
            localStorage.removeItem('youtube_api_key');
            apiKeyStatus.textContent = 'API 키가 삭제되었습니다.';
            apiKeyStatus.className = 'status-message status-error';
        }
        setTimeout(() => { apiKeyStatus.textContent = ''; }, 3000);
    });

    // Helper to format numbers
    const formatNumber = (num) => {
        if (num === null || num === undefined) return '0';
        return parseInt(num, 10).toLocaleString('ko-KR');
    };

    // Search
    searchBtn.addEventListener('click', async () => {
        const query = searchInput.value.trim();
        const apiKey = apiKeyInput.value.trim();

        if (!apiKey) {
            alert('YouTube API 키를 먼저 설정해주세요.');
            return;
        }

        if (!query) {
            alert('검색어를 입력해주세요.');
            return;
        }

        searchBtn.disabled = true;
        searchStatus.textContent = '검색 중... (API 호출 중)';
        resultsTbody.innerHTML = '<tr><td colspan="8" class="empty-state">검색 중입니다...</td></tr>';
        downloadCsvBtn.disabled = true;

        try {
            // 1. Search API (Get video IDs)
            const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=50&q=${encodeURIComponent(query)}&key=${apiKey}`;
            const searchRes = await fetch(searchUrl);
            const searchData = await searchRes.json();

            if (searchData.error) {
                throw new Error(searchData.error.message);
            }

            if (!searchData.items || searchData.items.length === 0) {
                resultsTbody.innerHTML = '<tr><td colspan="8" class="empty-state">검색 결과가 없습니다.</td></tr>';
                searchStatus.textContent = '';
                searchBtn.disabled = false;
                return;
            }

            const videoIds = searchData.items.map(item => item.id.videoId).join(',');

            // 2. Videos API (Get statistics & tags)
            const videosUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${videoIds}&key=${apiKey}`;
            const videosRes = await fetch(videosUrl);
            const videosData = await videosRes.json();

            if (videosData.error) {
                throw new Error(videosData.error.message);
            }

            // 3. Collect Channel IDs to get subscriber count
            // Need to split into chunks of max 50 for channels API if we have many, but we only fetched max 50 videos
            const channelIdsSet = new Set(videosData.items.map(item => item.snippet.channelId));
            const channelIds = Array.from(channelIdsSet).join(',');

            // 4. Channels API (Get subscriber count)
            const channelsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${channelIds}&key=${apiKey}`;
            const channelsRes = await fetch(channelsUrl);
            const channelsData = await channelsRes.json();

            if (channelsData.error) {
                throw new Error(channelsData.error.message);
            }

            // Create a channel map for easy lookup
            const channelMap = {};
            if (channelsData.items) {
                channelsData.items.forEach(channel => {
                    channelMap[channel.id] = channel.statistics.subscriberCount || '0';
                });
            }

            // 5. Combine Data
            currentResults = videosData.items.map(video => {
                const snippet = video.snippet;
                const stats = video.statistics;
                return {
                    videoId: video.id,
                    thumbnail: snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || '',
                    title: snippet.title,
                    channelTitle: snippet.channelTitle,
                    description: snippet.description,
                    tags: snippet.tags ? snippet.tags.join(', ') : '없음',
                    viewCount: parseInt(stats.viewCount || '0', 10),
                    likeCount: parseInt(stats.likeCount || '0', 10),
                    subscriberCount: parseInt(channelMap[snippet.channelId] || '0', 10)
                };
            });

            // 6. Sort by View Count (Descending)
            currentResults.sort((a, b) => b.viewCount - a.viewCount);

            // 7. Render
            renderTable();
            searchStatus.textContent = `${currentResults.length}개의 결과를 조회수 순으로 가져왔습니다.`;
            downloadCsvBtn.disabled = false;

        } catch (error) {
            console.error(error);
            resultsTbody.innerHTML = `<tr><td colspan="8" class="empty-state" style="color: var(--error-color);">오류가 발생했습니다: ${error.message}</td></tr>`;
            searchStatus.textContent = '검색 실패';
        } finally {
            searchBtn.disabled = false;
        }
    });

    // Enter key support for search
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            searchBtn.click();
        }
    });

    function renderTable() {
        resultsTbody.innerHTML = '';
        currentResults.forEach(item => {
            const tr = document.createElement('tr');
            
            tr.innerHTML = `
                <td class="thumbnail-cell">
                    <a href="https://www.youtube.com/watch?v=${item.videoId}" target="_blank">
                        <img src="${item.thumbnail}" alt="thumbnail">
                    </a>
                </td>
                <td class="title-cell" title="${escapeHtml(item.title)}">
                    <a href="https://www.youtube.com/watch?v=${item.videoId}" target="_blank">
                        ${escapeHtml(item.title)}
                    </a>
                </td>
                <td class="channel-cell" title="${escapeHtml(item.channelTitle)}">${escapeHtml(item.channelTitle)}</td>
                <td class="desc-cell" title="${escapeHtml(item.description)}"><div class="clamp-text">${escapeHtml(item.description)}</div></td>
                <td class="tags-cell" title="${escapeHtml(item.tags)}"><div class="clamp-text">${escapeHtml(item.tags)}</div></td>
                <td class="number-col">${formatNumber(item.viewCount)}</td>
                <td class="number-col">${formatNumber(item.likeCount)}</td>
                <td class="number-col">${formatNumber(item.subscriberCount)}</td>
            `;
            resultsTbody.appendChild(tr);
        });
    }

    // CSV Download Function
    downloadCsvBtn.addEventListener('click', () => {
        if (currentResults.length === 0) return;

        // Headers
        let csvContent = '\uFEFF'; // BOM for Excel encoding to support Korean
        csvContent += '영상링크,제목,채널명,설명,태그,조회수,좋아요수,구독자수\n';

        currentResults.forEach(item => {
            // Escape quotes and wrap fields with commas in quotes
            const row = [
                escapeCsv(`https://www.youtube.com/watch?v=${item.videoId}`),
                escapeCsv(item.title),
                escapeCsv(item.channelTitle),
                escapeCsv(item.description),
                escapeCsv(item.tags),
                item.viewCount,
                item.likeCount,
                item.subscriberCount
            ].join(',');
            csvContent += row + '\n';
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', 'youtube_search_results.csv');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    });

    function escapeHtml(unsafe) {
        return (unsafe || '').toString()
             .replace(/&/g, "&amp;")
             .replace(/</g, "&lt;")
             .replace(/>/g, "&gt;")
             .replace(/"/g, "&quot;")
             .replace(/'/g, "&#039;");
    }

    function escapeCsv(str) {
        let result = (str || '').toString();
        result = result.replace(/"/g, '""'); // Escape double quotes
        return `"${result}"`; // Always wrap in quotes to handle commas, newlines, etc.
    }
});
