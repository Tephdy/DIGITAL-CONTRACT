'use strict';

(() => {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const pageState = document.getElementById('pageState');
  const content = document.getElementById('signingContent');
  const form = document.getElementById('signatureForm');
  const canvas = document.getElementById('signatureCanvas');
  const context = canvas.getContext('2d');
  const drawPanel = document.getElementById('drawPanel');
  const typedPanel = document.getElementById('typedPanel');
  const typedSignature = document.getElementById('typedSignature');
  const signedName = document.getElementById('signedName');
  const acceptTerms = document.getElementById('acceptTerms');
  const submitButton = document.getElementById('submitSignature');
  const formError = document.getElementById('formError');
  let hasSignature = false;
  let drawing = false;
  let signingToken = token;

  context.lineWidth = 3.2;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#17231d';

  function showState(message, tone = 'loading') {
    pageState.replaceChildren();
    pageState.className = `state-card ${tone}`;
    if (tone === 'loading') {
      const loader = document.createElement('span');
      loader.className = 'loader';
      loader.setAttribute('aria-hidden', 'true');
      pageState.append(loader);
    }
    const text = document.createElement('p');
    text.textContent = message;
    pageState.append(text);
    pageState.classList.remove('hidden');
    content.classList.add('hidden');
  }

  function showError(message) {
    formError.textContent = message;
    formError.classList.remove('hidden');
  }

  function hideError() {
    formError.textContent = '';
    formError.classList.add('hidden');
  }

  function formatDate(value) {
    if (!value) return 'Not specified';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }

  function setText(id, value, fallback = 'Not specified') {
    document.getElementById(id).textContent = value || fallback;
  }

  function documentPreviewUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      if (!['https:', 'http:'].includes(url.protocol)) return '';
      if (url.hostname === 'docs.google.com') {
        return url.href.replace(/\/(edit|view)(\?.*)?$/, '/preview');
      }
      if (url.hostname === 'drive.google.com') {
        const fileId = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get('id');
        return fileId ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview` : url.href;
      }
      return '';
    } catch (_) {
      return '';
    }
  }

  function renderContract(contract) {
    setText('contractControlNumber', contract.controlNumber, '');
    setText('tenantName', contract.fullName);
    signedName.value = contract.fullName || '';
    setText('propertyName', contract.property);
    setText('unitNumber', contract.unitNo);
    setText('leasePeriod', `${formatDate(contract.rentalStart)} – ${formatDate(contract.rentalEnd)}`);
    setText('monthlyRate', contract.rate ? `₱${contract.rate}` : '');

    if (contract.agreementText) {
      setText('contractTerms', contract.agreementText);
      document.getElementById('contractTermsWrap').classList.remove('hidden');
    }

    const link = contract.pdfUrl || contract.signedContractUrl || contract.docUrl || '';
    const preview = documentPreviewUrl(link);
    if (preview) {
      document.getElementById('contractFrame').src = preview;
      document.getElementById('openDocumentLink').href = link;
      document.getElementById('documentWrap').classList.remove('hidden');
    }
  }

  function getPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const point = getPoint(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
    drawing = true;
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    event.preventDefault();
    const point = getPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
    hasSignature = true;
  });

  function stopDrawing() {
    if (!drawing) return;
    drawing = false;
    context.closePath();
  }

  canvas.addEventListener('pointerup', stopDrawing);
  canvas.addEventListener('pointercancel', stopDrawing);
  canvas.addEventListener('lostpointercapture', stopDrawing);

  document.getElementById('clearSignature').addEventListener('click', () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    hasSignature = false;
    hideError();
  });

  document.querySelectorAll('input[name="signatureMethod"]').forEach((input) => {
    input.addEventListener('change', () => {
      const useTyped = input.checked && input.value === 'typed';
      if (!input.checked) return;
      drawPanel.classList.toggle('hidden', useTyped);
      typedPanel.classList.toggle('hidden', !useTyped);
      hideError();
    });
  });

  async function loadContract() {
    if (!signingToken) {
      showState('This signing link is incomplete. Please ask office staff for a new QR code.', 'error');
      return;
    }
    try {
      const response = await fetch(`/api/tenant-signing/${encodeURIComponent(signingToken)}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        showState(data.error || 'This signing link is not available.', 'error');
        return;
      }
      if (data.status === 'complete') {
        showState('This contract has already been signed. Thank you.', 'success');
        return;
      }
      renderContract(data.contract);
      pageState.classList.add('hidden');
      content.classList.remove('hidden');
    } catch (_) {
      showState('Could not load the contract. Check your internet connection and ask office staff for a new signing link if needed.', 'error');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();
    const fullName = signedName.value.trim();
    const method = document.querySelector('input[name="signatureMethod"]:checked')?.value;
    const signature = method === 'typed' ? typedSignature.value.trim() : (hasSignature ? canvas.toDataURL('image/png') : '');
    if (!fullName) {
      showError('Enter your full name to continue.');
      signedName.focus();
      return;
    }
    if (!signature) {
      showError(method === 'typed' ? 'Type your full name as your signature.' : 'Draw your signature, or choose the Type option.');
      (method === 'typed' ? typedSignature : canvas).focus();
      return;
    }
    if (!acceptTerms.checked) {
      showError('Please confirm that you have reviewed and agree to sign this contract electronically.');
      acceptTerms.focus();
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = 'Submitting signature…';
    try {
      const response = await fetch(`/api/tenant-signing/${encodeURIComponent(signingToken)}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          accepted: true,
          signedName: fullName,
          signatureType: method,
          signature
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        showError(data.error || 'Your signature could not be submitted. Ask office staff for help.');
        submitButton.disabled = false;
        submitButton.textContent = 'Sign contract';
        return;
      }
      signingToken = '';
      form.classList.add('hidden');
      document.querySelector('.contract-card').classList.add('hidden');
      showState('Your signature has been added to the Google Doc, a signed PDF has been uploaded, and the contract system has been updated. Thank you.', 'success');
    } catch (_) {
      showError('A connection error prevented submission. Your signature was not confirmed. Please ask office staff for help.');
      submitButton.disabled = false;
      submitButton.textContent = 'Sign contract';
    }
  });

  loadContract();
})();
