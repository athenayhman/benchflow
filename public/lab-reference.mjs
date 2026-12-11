// Add project-authorized reference data for your own deployment.
export const protocolIndex = [];
export const labMaterials = [{id:'material-001',title:'Sample stock entry',group:'Demo inventory'}];
export const sdsCatalog = [];
export const historicalRun = null;

export const canUseCatalogSds = entry => entry?.kind === 'cited' || entry?.kind === 'candidate';

export function reviewMaterials(projectId, labels, documents) {
  const projectLabels = labels.filter(item => item.projectId === projectId);
  const projectDocuments = documents.filter(item => item.projectId === projectId);
  return labMaterials.map(material => {
    const label = projectLabels.find(item => item.materialId === material.id);
    const records = projectDocuments.filter(item => item.materialId === material.id);
    const normalize = value => (value || '').trim().toLowerCase();
    const matchingRecords = label ? records.filter(item => ['manufacturer','product','formulation'].every(
      key => normalize(item[key]) === normalize(label[key])
    )) : records;
    const status = matchingRecords.some(item => item.status === 'Verified') ? 'Verified'
      : matchingRecords.length ? 'Needs review' : label ? 'Needs SDS' : 'Needs label';
    return {...material, label, records, status};
  });
}

