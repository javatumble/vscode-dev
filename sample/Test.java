class Test {
    private List<Farm> convertFarmDTOArrayToFarms(FarmDTO[] farmDTOArray, Long partyCCID) {

		List<Farm> farms = new ArrayList<>();

		if (farmDTOArray != null) {

			for (FarmDTO farmDTO : farmDTOArray) {

				if (farmDTO != null) {

					FarmYearDTO farmYearDTO = farmDTO.getFarmYearList()[0];

					if (farmYearDTO != null) {

						ProducerDTO operator = farmYearDTO.getOperator();

						if (operator != null) {

							TractDTO[] tractList = farmYearDTO.getTractList();

							if (tractList != null) {

								List<Tract> tracts = new ArrayList<>();

								for (TractDTO tractDTO : tractList) {

									if (tractDTO != null) {

										Boolean inactiveIndicator = tractDTO.getInactiveIndicator();

										if (inactiveIndicator != null && !inactiveIndicator) {

											ProducerDTO[] ownerList = tractDTO.getOwnerList();

											if (ownerList != null) {

												List<Long> ownerCoreCustomerIdentifiers = new ArrayList<Long>();

												for (ProducerDTO ownerProducer : ownerList) {

													if (ownerProducer != null) {

														ownerCoreCustomerIdentifiers
																.add(ownerProducer.getCoreCustomerId());
													}
												}

												List<Long> otherProducerCoreCustomerIdentifiers = new ArrayList<Long>();

												ProducerDTO[] otherProducers = tractDTO.getOtherProducerList();

												if (otherProducers != null) {

													for (ProducerDTO otherProducer : otherProducers) {

														if (otherProducer != null) {

															otherProducerCoreCustomerIdentifiers
																	.add(otherProducer.getCoreCustomerId());
														}
													}
												}

												// Only include this tract if the producer is associated with it in some
												// way.
												if (ownerCoreCustomerIdentifiers.contains(partyCCID)
														|| partyCCID.equals(operator.getCoreCustomerId())
														|| otherProducerCoreCustomerIdentifiers.contains(partyCCID)) {

													Tract tractBO = new Tract();
													tractBO.setTractNumber(tractDTO.getNumber());
													tractBO.setFarmlandAcres(tractDTO.getFarmlandAcres());
													tractBO.setCroplandAcres(tractDTO.getCroplandAcres());
													tractBO.setOwners(ownerCoreCustomerIdentifiers);
													tractBO.setOtherProducers(otherProducerCoreCustomerIdentifiers);
													tracts.add(tractBO);
												}
											}
										}
									}
								}

								// Only include this farm if the producer is associated with at least one of its
								// tracts.
								if (!tracts.isEmpty()) {

									Farm farm = new Farm();

									farm.setFarmNumber(farmDTO.getNumber());
									farm.setCountyCode(farmDTO.getAdminCountyCode());
									farm.setStateCode(farmDTO.getAdminStateCode());
									farm.setTracts(tracts);
									farm.setOperator(farmYearDTO.getOperator().getCoreCustomerId());

									farms.add(farm);
								}
							}
						}
					}
				}
			}
		}

		return farms;

	}
}